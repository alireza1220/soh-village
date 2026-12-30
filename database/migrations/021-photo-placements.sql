-- Migration 021: show one uploaded photo in several places. Safe to run again.
-- Run in Supabase > SQL Editor AFTER migration 020, and BEFORE the new site code goes live (the old photos still show if you are late).
-- Once this has run, do NOT run 011, 013 or 014 again: they would rebuild the view with fewer columns and fail ("cannot drop columns from view").
--   site_photos.also_in     extra places the photo is shown: 'home' (highlighted), or a section slug. Its own section and the gallery need no entry.
--   site_photos.hidden_in   places it is hidden from. A photo shows in place P when (P is its section, or 'gallery', or in also_in) and P is not in hidden_in.
--   public_site_photos      also exposes also_in and hidden_in (appended at the END).
-- There is still ONE row and ONE file per picture: the places only refer to it.
alter table public.site_photos add column if not exists also_in text[] not null default '{}';
alter table public.site_photos add column if not exists hidden_in text[] not null default '{}';
do $$
declare col text;
begin
  foreach col in array array['also_in', 'hidden_in'] loop
    if not exists (select 1 from pg_constraint where conname = 'site_photos_' || col || '_check') then
      execute format(
        'alter table public.site_photos add constraint %I check (cardinality(%I) <= 40 and array_position(%I, null) is null and array_to_string(%I, '','') ~ %L)',
        'site_photos_' || col || '_check', col, col, col, '^([a-z0-9-]{2,40}(,[a-z0-9-]{2,40})*)?$');
    end if;
  end loop;
end $$;

create or replace view public.public_site_photos as
  select id, section, shot_id, file, width, height, caption_fa, caption_en, credit, license, created_at, group_id, place_key, also_in, hidden_in
  from public.site_photos;
revoke all on public.public_site_photos from anon, authenticated;
grant select on public.public_site_photos to anon, authenticated;
grant all on public.site_photos to service_role;

-- ---------- hide, show elsewhere and move the cards and blocks of the pages (same migration, src/lib/site-layout.ts) ----------
-- Only what differs from the code is stored. Keys, not copies: a card's text and photos stay where they are.
--   site_placements  item_key = "<section>/<card>", "p:<place id>" or "<page>/_<block>"; also_in = other pages it shows on; hidden_in = pages it is hidden from.
--   site_orders      list_key = "lead|", "main|", "cards|", "band|" or "photos|" + what is ordered; keys = the order (anything not listed follows).
create table if not exists public.site_placements (
  item_key text primary key check (item_key ~ '^([a-z0-9-]{2,40}/_?[a-z0-9-]{1,80}|p:[0-9a-f-]{36})$'),
  also_in text[] not null default '{}' check (cardinality(also_in) <= 40 and array_position(also_in, null) is null and array_to_string(also_in, ',') ~ '^([a-z0-9-]{2,40}(,[a-z0-9-]{2,40})*)?$'),
  hidden_in text[] not null default '{}' check (cardinality(hidden_in) <= 40 and array_position(hidden_in, null) is null and array_to_string(hidden_in, ',') ~ '^([a-z0-9-]{2,40}(,[a-z0-9-]{2,40})*)?$'),
  updated_at timestamptz not null default now()
);
create table if not exists public.site_orders (
  list_key text primary key check (list_key ~ '^(lead|main|cards|band|photos)\|[A-Za-z0-9:/._-]{2,130}$'),
  keys text[] not null default '{}' check (cardinality(keys) <= 1000 and array_position(keys, null) is null),
  updated_at timestamptz not null default now()
);
-- Server only: RLS with no policies; the public reads the two views below.
alter table public.site_placements enable row level security;
alter table public.site_orders enable row level security;
revoke all on public.site_placements from anon, authenticated;
revoke all on public.site_orders from anon, authenticated;
create or replace view public.public_site_placements as select item_key, also_in, hidden_in from public.site_placements;
create or replace view public.public_site_orders as select list_key, keys from public.site_orders;
revoke all on public.public_site_placements from anon, authenticated;
revoke all on public.public_site_orders from anon, authenticated;
grant select on public.public_site_placements to anon, authenticated;
grant select on public.public_site_orders to anon, authenticated;
grant all on public.site_placements to service_role;
grant all on public.site_orders to service_role;
