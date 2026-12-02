-- Migration 011: photos that admins upload from the site: for the "photo needed" boxes and as extra photos of any section (they also show in the gallery). Safe to run more than once.
-- Run in Supabase > SQL Editor AFTER migration 010, and BEFORE the new site code goes live.
--   1. public.site_photos          one row per uploaded photo; section = the page it belongs to ('village' or a section slug); shot_id = the box it fills in src/lib/photos.ts (e.g. 'golileh'), empty for an extra photo. Server only (RLS on, no policies).
--   2. public.public_site_photos   the public view: explicit columns, no author.
--   3. bucket site-photos          public, 600 KB per file, webp/jpeg. Files "<section>/<name>"; uploads only through signed URLs the server gives admins.
--   4. grants                      explicit service_role grants.

create table if not exists public.site_photos (
  id         uuid primary key default gen_random_uuid(),
  section    text not null check (section ~ '^[a-z0-9-]{2,40}$'),
  shot_id    text check (shot_id is null or shot_id ~ '^[a-z0-9-]{2,40}$'),
  file       text not null check (file ~ '^[a-z0-9]{10,16}\.(webp|jpg)$'),
  width      integer not null check (width between 1 and 6000),
  height     integer not null check (height between 1 and 6000),
  caption_fa text check (caption_fa is null or char_length(caption_fa) <= 200),
  caption_en text check (caption_en is null or char_length(caption_en) <= 200),
  credit     text not null check (char_length(credit) between 1 and 80),
  license    text not null default 'Used with permission' check (char_length(license) between 1 and 80),
  author_id  uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists site_photos_section_idx on public.site_photos (section, created_at);
alter table public.site_photos enable row level security;
revoke all on public.site_photos from anon, authenticated;

create or replace view public.public_site_photos as
  select id, section, shot_id, file, width, height, caption_fa, caption_en, credit, license, created_at
  from public.site_photos;
revoke all on public.public_site_photos from anon, authenticated;
grant select on public.public_site_photos to anon, authenticated;

insert into storage.buckets (id, name, public) values ('site-photos', 'site-photos', true)
  on conflict (id) do update set public = true;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit')
     and exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    update storage.buckets set file_size_limit = 614400, allowed_mime_types = array['image/webp','image/jpeg'] where id = 'site-photos';
  else
    raise exception 'storage.buckets has no file_size_limit / allowed_mime_types columns: the image size and type limits cannot be set. Upgrade the Supabase project before running this migration.';
  end if;
end $$;

grant usage on schema public to service_role;
grant all on public.site_photos to service_role;
