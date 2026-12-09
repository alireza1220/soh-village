-- Migration 013: several photos for one event (different angles) share one caption on the page. Safe to run again.
-- Run in Supabase > SQL Editor AFTER migration 012, and BEFORE the new site code goes live.
--   site_photos.group_id   photos of one event share the id of the first photo of the set (empty = a photo on its own).
--                          The section page shows a set as ONE card (one caption, the angles as thumbnails);
--                          the gallery still lists every photo separately. No foreign key: a set survives its first photo being removed.
--   public_site_photos     also exposes group_id (appended at the END).
alter table public.site_photos add column if not exists group_id uuid;
create index if not exists site_photos_group_idx on public.site_photos (group_id) where group_id is not null;

create or replace view public.public_site_photos as
  select id, section, shot_id, file, width, height, caption_fa, caption_en, credit, license, created_at, group_id
  from public.site_photos;
revoke all on public.public_site_photos from anon, authenticated;
grant select on public.public_site_photos to anon, authenticated;
grant all on public.site_photos to service_role;
