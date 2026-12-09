-- Migration 014: photos and notes on every place card, admin-added places, and a Food and fruits section. Safe to run again.
-- Run in Supabase > SQL Editor AFTER migration 013, and BEFORE the new site code goes live.
--   1. site_photos.place_key   a photo set can belong to a card: "<section>/<card title slug>" for the cards written in the code (e.g. 'tourism/imamzadeh-yusuf'),
--                              or "p:<place id>" for a place an admin added. Such photos show inside that card (and still in the gallery).
--   2. public.site_places      places (cards) that admins add to any section: bilingual title and Markdown text, status, source. Server only (RLS on, no policies).
--   3. public.public_site_places  the public view (explicit columns, no author).
--   4. public_site_photos      also exposes place_key (appended at the END).

-- 1. Photos on cards ---------------------------------------------------------------------------------------------------------
alter table public.site_photos add column if not exists place_key text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'site_photos_place_key_check') then
    alter table public.site_photos add constraint site_photos_place_key_check check (place_key is null or place_key ~ '^([a-z0-9-]{2,40}/[a-z0-9-]{1,80}|p:[0-9a-f-]{36})$');
  end if;
end $$;
create index if not exists site_photos_place_idx on public.site_photos (place_key) where place_key is not null;

-- 2. Places --------------------------------------------------------------------------------------------------------------------
create table if not exists public.site_places (
  id         uuid primary key default gen_random_uuid(),
  section    text not null check (section ~ '^[a-z0-9-]{2,40}$'),
  title_fa   text not null default '' check (char_length(title_fa) <= 120),
  title_en   text not null default '' check (char_length(title_en) <= 120),
  text_fa    text not null default '' check (char_length(text_fa) <= 3000),   -- Markdown
  text_en    text not null default '' check (char_length(text_en) <= 3000),   -- Markdown
  status     text check (status is null or status in ('reported', 'unverified', 'family')),
  source     text check (source is null or char_length(source) <= 200),
  author_id  uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_places_has_title check (char_length(title_fa) > 0 or char_length(title_en) > 0)
);
drop trigger if exists site_places_touch on public.site_places;
create trigger site_places_touch before update on public.site_places
  for each row execute function public.post_touch();            -- sets updated_at (function from migration 006)
create index if not exists site_places_section_idx on public.site_places (section, created_at);
alter table public.site_places enable row level security;
revoke all on public.site_places from anon, authenticated;

-- 3. Public views --------------------------------------------------------------------------------------------------------------
create or replace view public.public_site_places as
  select id, section, title_fa, title_en, text_fa, text_en, status, source, created_at
  from public.site_places;
revoke all on public.public_site_places from anon, authenticated;
grant select on public.public_site_places to anon, authenticated;

create or replace view public.public_site_photos as
  select id, section, shot_id, file, width, height, caption_fa, caption_en, credit, license, created_at, group_id, place_key
  from public.site_photos;
revoke all on public.public_site_photos from anon, authenticated;
grant select on public.public_site_photos to anon, authenticated;

grant usage on schema public to service_role;
grant all on public.site_photos to service_role;
grant all on public.site_places to service_role;
