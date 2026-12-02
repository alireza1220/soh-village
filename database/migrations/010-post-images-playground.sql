-- Migration 010: captions for post images, and the admin playground (private pages + comments). Safe to run more than once.
-- Run in Supabase > SQL Editor AFTER migration 009, and BEFORE the new site code goes live.
--   1. posts.cover_caption_fa / cover_caption_en   a short caption under the cover image (<= 200 characters, optional).
--   2. public_posts view                            also exposes the two captions (appended at the END).
--      Images INSIDE a post's text need no column: they live in the existing public bucket 'post-images' under "b/<post id>/<name>"
--      and are referenced from the Markdown as ![caption](img:<name>).
--   3. public.playground_pages                      admin-only draft pages for review. Never public, never published. Server only (RLS on, no policies).
--   4. public.playground_comments                   comments on a playground page (admins only, through the server).
--   5. bucket playground-images                     PRIVATE, 600 KB per file, webp/jpeg. Read through short-lived signed URLs the server makes for admins.
--   6. grants                                       explicit service_role grants.

-- 1. Cover captions ---------------------------------------------------------------------------------------------------------
alter table public.posts add column if not exists cover_caption_fa text;
alter table public.posts add column if not exists cover_caption_en text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'posts_cover_caption_fa_check') then
    alter table public.posts add constraint posts_cover_caption_fa_check check (cover_caption_fa is null or char_length(cover_caption_fa) <= 200);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'posts_cover_caption_en_check') then
    alter table public.posts add constraint posts_cover_caption_en_check check (cover_caption_en is null or char_length(cover_caption_en) <= 200);
  end if;
end $$;

-- 2. Public view (new columns at the END: create or replace view cannot reorder) --------------------------------------------
create or replace view public.public_posts as
  select id, kind, title_fa, title_en, body_fa, body_en, event_at, place_fa, place_en, published_at, created_at, priority, cover,
         cover_caption_fa, cover_caption_en
  from public.posts
  where published = true;

revoke all on public.public_posts from anon, authenticated;
grant select on public.public_posts to anon, authenticated;

-- 3. Playground pages -------------------------------------------------------------------------------------------------------
create table if not exists public.playground_pages (
  id          uuid primary key default gen_random_uuid(),
  title       text not null default '' check (char_length(title) <= 140),
  body        text not null default '' check (char_length(body) <= 30000),   -- Markdown; images as ![caption](img:<name>)
  lang        text not null default 'fa' check (lang in ('fa', 'en')),        -- language (and direction) of the text
  author_id   uuid references auth.users (id) on delete set null,
  author_name text not null default '' check (char_length(author_name) <= 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists playground_touch on public.playground_pages;
create trigger playground_touch before update on public.playground_pages
  for each row execute function public.post_touch();            -- the function from migration 006 (sets updated_at)

create index if not exists playground_pages_updated_idx on public.playground_pages (updated_at desc);
alter table public.playground_pages enable row level security;   -- no policies = nobody but the server (service_role)
revoke all on public.playground_pages from anon, authenticated;

-- 4. Playground comments ----------------------------------------------------------------------------------------------------
create table if not exists public.playground_comments (
  id          uuid primary key default gen_random_uuid(),
  page_id     uuid not null references public.playground_pages (id) on delete cascade,
  author_id   uuid references auth.users (id) on delete set null,
  author_name text not null default '' check (char_length(author_name) <= 80),
  quote       text check (quote is null or char_length(quote) <= 300),   -- the part of the page the comment is about (optional)
  body        text not null check (char_length(body) between 1 and 2000),
  resolved    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists playground_comments_page_idx on public.playground_comments (page_id, created_at);
alter table public.playground_comments enable row level security;
revoke all on public.playground_comments from anon, authenticated;

-- 5. Private bucket ---------------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('playground-images', 'playground-images', false)
  on conflict (id) do update set public = false;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit')
     and exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    update storage.buckets set file_size_limit = 614400, allowed_mime_types = array['image/webp','image/jpeg'] where id = 'playground-images';
  else
    raise exception 'storage.buckets has no file_size_limit / allowed_mime_types columns: the image size and type limits cannot be set. Upgrade the Supabase project before running this migration.';
  end if;
end $$;

-- 6. Grants -----------------------------------------------------------------------------------------------------------------
grant usage on schema public to service_role;
grant all on public.posts               to service_role;
grant all on public.playground_pages    to service_role;
grant all on public.playground_comments to service_role;
