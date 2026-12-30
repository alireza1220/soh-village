-- Migration 019: the village map. Safe to run more than once.
--   user_places    each member's own private places.
--   map_features   what admins change on the public map: moved, renamed or hidden places, new places and labels, new roads.
--                  The places shipped with the code (src/lib/map-places.ts) need no rows; a row with the same id replaces one.
-- Run in Supabase > SQL Editor AFTER migration 018, and BEFORE the new site code goes live.
--   PRIVATE: only the member who made a place can see it, and only through the server (RLS on, no policies, no public view).
create table if not exists public.user_places (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  note       text not null default '' check (char_length(note) <= 500),
  lat        double precision not null check (lat between -90 and 90),
  lon        double precision not null check (lon between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists user_places_touch on public.user_places;
create trigger user_places_touch before update on public.user_places
  for each row execute function public.post_touch();               -- sets updated_at (function from migration 006)
create index if not exists user_places_user_idx on public.user_places (user_id, created_at desc);
alter table public.user_places enable row level security;
revoke all on public.user_places from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.user_places to service_role;

create table if not exists public.map_features (
  id         text primary key check (id ~ '^(soh-[0-9]{1,4}|[0-9a-f-]{36})$'),
  kind       text not null check (kind in ('place', 'road')),
  name_fa    text not null default '' check (char_length(name_fa) <= 80),
  name_en    text not null default '' check (char_length(name_en) <= 80),
  cat        text not null default 'local' check (cat in ('village', 'farm', 'landmark', 'pass', 'local', 'area', 'city')),
  status     text not null default 'confirmed' check (status in ('confirmed', 'check', 'estimate')),
  note_fa    text not null default '' check (char_length(note_fa) <= 500),
  note_en    text not null default '' check (char_length(note_en) <= 500),
  lat        double precision check (lat between -90 and 90),
  lon        double precision check (lon between -180 and 180),
  path       jsonb,                                  -- roads: [[lat, lon], ...], 2 to 500 points
  hidden     boolean not null default false,         -- a shipped place an admin removed
  author_id  uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint map_features_shape check (
    hidden or ((name_fa <> '' or name_en <> '') and (
      (kind = 'place' and lat is not null and lon is not null and path is null) or
      (kind = 'road' and path is not null and lat is null and lon is null))))
);
drop trigger if exists map_features_touch on public.map_features;
create trigger map_features_touch before update on public.map_features
  for each row execute function public.post_touch();
alter table public.map_features enable row level security;
revoke all on public.map_features from anon, authenticated;

-- A hidden row keeps its content for the admins, but the public only learns which id is hidden.
create or replace view public.public_map_features as
  select id, kind,
    case when hidden then '' else name_fa end as name_fa,
    case when hidden then '' else name_en end as name_en,
    cat, status,
    case when hidden then '' else note_fa end as note_fa,
    case when hidden then '' else note_en end as note_en,
    case when hidden then null else lat end as lat,
    case when hidden then null else lon end as lon,
    case when hidden then null else path end as path,
    hidden
  from public.map_features;
revoke all on public.public_map_features from anon, authenticated;
grant select on public.public_map_features to anon, authenticated;
grant all on public.map_features to service_role;
