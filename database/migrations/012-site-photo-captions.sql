-- Migration 012: longer captions for site photos (several lines, Markdown). Safe to run more than once.
-- Run in Supabase > SQL Editor AFTER migration 011, and BEFORE the new site code goes live.
--   site_photos.caption_fa / caption_en   up to 1000 characters (was 200). Newlines and Markdown are kept; the site renders them safely (no raw HTML).
do $$ declare c record; begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.site_photos'::regclass and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%caption_fa%' or pg_get_constraintdef(oid) ilike '%caption_en%')
  loop
    execute format('alter table public.site_photos drop constraint %I', c.conname);
  end loop;
  alter table public.site_photos add constraint site_photos_caption_fa_check check (caption_fa is null or char_length(caption_fa) <= 1000);
  alter table public.site_photos add constraint site_photos_caption_en_check check (caption_en is null or char_length(caption_en) <= 1000);
end $$;
