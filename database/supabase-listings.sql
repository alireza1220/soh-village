-- Village listings + accounts for Supabase (free plan). Run once in Supabase > SQL Editor. Safe to run again.
-- This file is the COMPLETE fresh-install end state and equals migrations 001-005 applied in order (see database/migrations/).
-- An existing database can run this file too: the upgrade blocks below bring older tables forward (it drops the retired
-- listings.manage_hash and listings.poster_name columns, which cannot be undone).
--
-- Everyone can LOOK at approved ads (view public_listings); every WRITE goes through the site's server routes, which need a
-- logged-in user. Ads go live at once (status 'approved', 30-day expiry set by the server on insert); there is no review queue.
-- Admins take ads down afterwards (rejected / removed); owners can hide their own ('archived'). Only approved, unexpired rows are public. A contact is shown only if the poster ticked
-- it for that ad (contact_public). The poster's first name and avatar are shown only if profiles.show_on_ads.
-- Rows you insert by hand in the Table Editor need an owner_id (any uuid) because of the listing_require_owner trigger.

create extension if not exists pgcrypto;

-- 1. Profiles: one row per auth user. Server only (service role). Phone is format-checked, NOT verified by SMS. -------------
create table if not exists public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  first_name  text not null check (char_length(first_name)  between 1 and 40),
  family_name text not null check (char_length(family_name) between 1 and 40),   -- never public
  phone       text not null check (phone ~ '^09[0-9]{9}$'),                       -- never public
  avatar      text check (avatar is null or avatar ~ '^[a-z0-9]{10,16}\.(webp|jpg)$'),  -- file name; object path is '<user_id>/<avatar>' in bucket 'avatars'
  show_on_ads boolean not null default true,                                      -- show first name + avatar on public ads
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function public.profile_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profile_touch on public.profiles;
create trigger profile_touch before update on public.profiles
  for each row execute function public.profile_touch();

alter table public.profiles enable row level security;          -- no policies = nobody but the server (service_role)
revoke all on public.profiles from anon, authenticated;

-- 2. Listings ---------------------------------------------------------------------------------------------------------
create table if not exists public.listings (
  id             uuid primary key default gen_random_uuid(),
  board          text not null default 'market' check (board in ('market','careers','needs','property')),
  type           text not null check (type in ('sell','need','service','seeking','hiring','offer','rent')),
  category       text not null,
  title          text not null check (char_length(title) between 1 and 120),
  quantity       text check (char_length(quantity) <= 80),
  price          text check (char_length(price) <= 80),
  area           text not null check (char_length(area) <= 80),
  available      text check (char_length(available) <= 80),
  details        text check (char_length(details) <= 800),
  contact_kind   text,
  contact_value  text check (char_length(contact_value) <= 60),
  contact_public boolean not null default false,                -- the poster's permission (per ad)
  ip_hash        text,                                          -- spam control only, never public
  status         text not null default 'approved' check (status in ('pending','approved','archived','rejected','removed')),
  created_at     timestamptz not null default now(),
  approved_at    timestamptz,
  expires_at     timestamptz,
  owner_id       uuid,                                          -- auth.users id of the poster (no FK on purpose); required on new rows (trigger); never public
  renewals       int not null default 0,                        -- how many times the poster renewed the 30 days
  images         text[] not null default '{}',  -- ordered photo file names "<id>.<webp|jpg>", first = cover (see Photos in README)
  updated_at     timestamptz not null default now()             -- maintained by the listing_touch trigger
);

-- Upgrade path for tables created by an older version of this file (no-op on a fresh install).
alter table public.listings add column if not exists owner_id    uuid;
alter table public.listings add column if not exists renewals    int not null default 0;
alter table public.listings add column if not exists updated_at  timestamptz not null default now();
alter table public.listings add column if not exists images text[] not null default '{}';
alter table public.listings add column if not exists board text not null default 'market';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_images_len') then
    alter table public.listings add constraint listings_images_len check (cardinality(images) <= 20);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_board_check') then
    alter table public.listings add constraint listings_board_check check (board in ('market','careers','needs','property'));
  end if;
end $$;
alter table public.listings drop constraint if exists listings_type_check;
alter table public.listings add constraint listings_type_check
  check (type in ('sell','need','service','seeking','hiring','offer','rent'));
-- Manage codes are retired: ownership is the logged-in user. The poster's name lives in profiles now.
-- Dropping the column also drops its unique constraint and index (listings_manage_hash_key).
alter table public.listings drop column if exists manage_hash;
alter table public.listings drop column if exists poster_name;

create index if not exists listings_owner_idx on public.listings (owner_id, created_at desc);
create index if not exists listings_status_idx on public.listings (status, expires_at);
create index if not exists listings_board_idx on public.listings (board, status, expires_at);
create index if not exists listings_ip_idx on public.listings (ip_hash, created_at);

-- owner_id is required on NEW rows (old rows may still be null, so this is a trigger, not NOT NULL).
create or replace function public.listing_require_owner() returns trigger language plpgsql as $$
begin
  if new.owner_id is null then
    raise exception 'listings.owner_id is required: a listing belongs to a logged-in user' using errcode = '23502';
  end if;
  return new;
end $$;

drop trigger if exists listing_require_owner on public.listings;
create trigger listing_require_owner before insert on public.listings
  for each row execute function public.listing_require_owner();

-- When an admin approves a row, start the 30-day clock.
create or replace function public.listing_on_approve() returns trigger language plpgsql as $$
begin
  -- Only the FIRST approval starts the 30-day clock. A re-approval after a poster edit keeps the old expiry,
  -- so edits cannot be used to dodge the renewal limit.
  if new.status = 'approved' and (old.status is distinct from 'approved') and old.approved_at is null then
    new.approved_at := now();
    new.expires_at  := now() + interval '30 days';
  end if;
  return new;
end $$;

drop trigger if exists listing_on_approve on public.listings;
create trigger listing_on_approve before update on public.listings
  for each row execute function public.listing_on_approve();

-- Keep updated_at current on every update. Named so it fires after listing_on_approve (triggers run alphabetically).
create or replace function public.listing_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists listing_touch on public.listings;
create trigger listing_touch before update on public.listings
  for each row execute function public.listing_touch();

-- Rate-limit log used by the server (kinds: post, manage, images, profile, avatar). Hashed IP and, when logged in, the user id. Never public.
create table if not exists public.rate_events (
  id         bigint generated always as identity primary key,
  ip_hash    text not null,
  user_id    uuid,
  kind       text not null,
  created_at timestamptz not null default now()
);
alter table public.rate_events add column if not exists user_id uuid;
create index if not exists rate_events_lookup_idx on public.rate_events (ip_hash, kind, created_at);
create index if not exists rate_events_user_idx on public.rate_events (user_id, kind, created_at);

alter table public.rate_events enable row level security;
revoke all on public.rate_events from anon, authenticated;
revoke all on sequence public.rate_events_id_seq from anon, authenticated;

-- Lock the base table: nobody but the server (service role) and you in the dashboard can read or write it.
alter table public.listings enable row level security;
revoke all on public.listings from anon, authenticated;

-- The public sees only this view: approved, unexpired rows. The column list is explicit on purpose: ip_hash, owner_id,
-- phone, family name, renewals, status and updated_at are NOT selected, so they can never leak. Do not use select *.
-- New columns go at the END (create or replace view cannot reorder). poster_avatar is '<user id>/<file name>'.
-- Contact only if the poster allowed it for this ad; first name + avatar only if profiles.show_on_ads.
-- Note: the view runs with its owner's rights, so anon can read it although the base tables are locked.
create or replace view public.public_listings as
  select l.id, l.type, l.category, l.title, l.quantity, l.price, l.area, l.available, l.details,
         case when l.contact_public then l.contact_kind  end as contact_kind,
         case when l.contact_public then l.contact_value end as contact_value,
         l.created_at, l.expires_at, l.images,
         l.board,
         case when p.show_on_ads then p.first_name end as poster_first_name,
         case when p.show_on_ads and p.avatar is not null then l.owner_id::text || '/' || p.avatar end as poster_avatar
  from public.listings l
  left join public.profiles p on p.user_id = l.owner_id
  where l.status = 'approved' and (l.expires_at is null or l.expires_at > now());

revoke all on public.public_listings from anon, authenticated;
grant select on public.public_listings to anon, authenticated;

-- Photos: one PUBLIC bucket. Objects are written only through short-lived signed upload URLs that the site's server
-- hands out; there are deliberately NO policies on storage.objects, so anon cannot write, delete or list anything.
-- Public buckets still serve a file to anyone who knows its (unguessable) URL.
insert into storage.buckets (id, name, public) values ('listing-images', 'listing-images', true)
  on conflict (id) do update set public = true;
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
  on conflict (id) do update set public = true;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit')
     and exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    update storage.buckets set file_size_limit = 614400, allowed_mime_types = array['image/webp','image/jpeg'] where id = 'listing-images';
    update storage.buckets set file_size_limit = 20480,  allowed_mime_types = array['image/webp','image/jpeg'] where id = 'avatars';
  else
    raise exception 'storage.buckets has no file_size_limit / allowed_mime_types columns: the photo and avatar size and type limits cannot be set. Upgrade the Supabase project.';
  end if;
end $$;

-- The server (secret / service_role key) needs its own grants on the locked tables. Without them every post fails
-- with "permission denied for table ..." (42501). Same as migrations/004 and 005.
grant usage on schema public to service_role;
grant all on public.listings    to service_role;
grant all on public.rate_events to service_role;
grant all on public.profiles    to service_role;
grant all on all sequences in schema public to service_role;

-- ===== Migration 006: admin role + posts (same as database/migrations/006-admin-posts.sql) =====
-- 1. Role -------------------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists role text not null default 'user';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_role_check') then
    alter table public.profiles add constraint profiles_role_check check (role in ('user', 'admin'));
  end if;
end $$;

-- 2. Posts ------------------------------------------------------------------------------------------------------------
create table if not exists public.posts (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('news', 'blog', 'event')),
  title_fa     text not null default '' check (char_length(title_fa) <= 140),
  title_en     text not null default '' check (char_length(title_en) <= 140),
  body_fa      text not null default '' check (char_length(body_fa) <= 10000),
  body_en      text not null default '' check (char_length(body_en) <= 10000),
  event_at     timestamptz,                                                       -- events only: when it happens
  place_fa     text check (place_fa is null or char_length(place_fa) <= 120),
  place_en     text check (place_en is null or char_length(place_en) <= 120),
  published    boolean not null default false,
  published_at timestamptz,                                                       -- set the first time it is published
  author_id    uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint posts_has_title check (char_length(title_fa) > 0 or char_length(title_en) > 0),
  constraint posts_event_needs_date check (kind <> 'event' or event_at is not null)
);

create or replace function public.post_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists post_touch on public.posts;
create trigger post_touch before update on public.posts
  for each row execute function public.post_touch();

create index if not exists posts_public_idx on public.posts (published, published_at desc);
create index if not exists posts_event_idx on public.posts (kind, event_at);

alter table public.posts enable row level security;          -- no policies = nobody but the server (service_role)
revoke all on public.posts from anon, authenticated;

-- 3. Public view ------------------------------------------------------------------------------------------------------
-- Explicit columns, published only. No author id, no drafts. Do not use select *.
create or replace view public.public_posts as
  select id, kind, title_fa, title_en, body_fa, body_en, event_at, place_fa, place_en, published_at, created_at
  from public.posts
  where published = true;

revoke all on public.public_posts from anon, authenticated;
grant select on public.public_posts to anon, authenticated;

-- 4. Grants -----------------------------------------------------------------------------------------------------------
grant usage on schema public to service_role;
grant all on public.posts    to service_role;
grant all on public.profiles to service_role;

-- ===== Migration 007: post priority + cover (same as database/migrations/007-post-priority-cover.sql) =====
-- 1. Priority ---------------------------------------------------------------------------------------------------------
alter table public.posts add column if not exists priority text not null default 'normal';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'posts_priority_check') then
    alter table public.posts add constraint posts_priority_check check (priority in ('normal', 'featured', 'urgent'));
  end if;
end $$;
create index if not exists posts_priority_idx on public.posts (priority, published_at desc) where published;

-- 2. Cover ------------------------------------------------------------------------------------------------------------
alter table public.posts add column if not exists cover text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'posts_cover_check') then
    alter table public.posts add constraint posts_cover_check check (cover is null or cover ~ '^[a-z0-9]{10,16}\.(webp|jpg)$');
  end if;
end $$;

-- 3. Storage bucket ---------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('post-images', 'post-images', true)
  on conflict (id) do update set public = true;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit')
     and exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    update storage.buckets set file_size_limit = 614400, allowed_mime_types = array['image/webp','image/jpeg'] where id = 'post-images';
  else
    raise exception 'storage.buckets has no file_size_limit / allowed_mime_types columns: the image size and type limits cannot be set. Upgrade the Supabase project before running this migration.';
  end if;
end $$;

-- 4. Public view (new columns are appended at the END: create or replace view cannot reorder) --------------------------
create or replace view public.public_posts as
  select id, kind, title_fa, title_en, body_fa, body_en, event_at, place_fa, place_en, published_at, created_at, priority, cover
  from public.posts
  where published = true;

revoke all on public.public_posts from anon, authenticated;
grant select on public.public_posts to anon, authenticated;

grant all on public.posts to service_role;

-- ===== Migration 008: address + verified + no public phone (same as database/migrations/008-address-verified-contact.sql) =====
-- 1. Address ----------------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists address text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_address_check') then
    alter table public.profiles add constraint profiles_address_check check (address is null or char_length(address) between 5 and 200);
  end if;
end $$;

-- 2. Verified seller --------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists verified boolean not null default false;
alter table public.profiles add column if not exists verified_at timestamptz;

-- 3. Public view: contact columns stay (same names and types, so create or replace works) but are always null -------------
create or replace view public.public_listings as
  select l.id, l.type, l.category, l.title, l.quantity, l.price, l.area, l.available, l.details,
         null::text as contact_kind,
         null::text as contact_value,
         l.created_at, l.expires_at, l.images,
         l.board,
         case when p.show_on_ads then p.first_name end as poster_first_name,
         case when p.show_on_ads and p.avatar is not null then l.owner_id::text || '/' || p.avatar end as poster_avatar,
         coalesce(p.verified, false) as poster_verified
  from public.listings l
  left join public.profiles p on p.user_id = l.owner_id
  where l.status = 'approved' and (l.expires_at is null or l.expires_at > now());

revoke all on public.public_listings from anon, authenticated;
grant select on public.public_listings to anon, authenticated;

grant all on public.profiles to service_role;

-- Migration 009 (same SQL as database/migrations/009-ads-live-archive.sql): ads go live at once + owners can archive. Safe to run more than once.
-- Run in Supabase > SQL Editor AFTER migration 008, and BEFORE the new site code goes live.
--   1. listings.status       gains 'archived' (the owner hid the ad; photos and data are kept; not public; can be restored).
--   2. pending rows          become 'approved' (new policy: there is no review queue; admins take ads down afterwards).
--      approved_at / expires_at are filled in when empty (now / now + 30 days) so those ads are public and expire normally.
--   3. status default        'approved' (the site also sets status, approved_at and expires_at itself on insert, because the
--                            listing_on_approve trigger only runs on UPDATE).
-- public_listings is unchanged: it already shows only status = 'approved' (and unexpired), so archived ads are never public.

-- 1. Allow 'archived' (find the real constraint name, whatever it was called) -----------------------------------------------
do $$ declare c record; begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.listings'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%status%'
      and pg_get_constraintdef(oid) ilike '%pending%'
  loop
    execute format('alter table public.listings drop constraint %I', c.conname);
  end loop;
  alter table public.listings add constraint listings_status_check
    check (status in ('pending','approved','archived','rejected','removed'));
end $$;

-- 2. No review queue: pending ads go live -----------------------------------------------------------------------------------
update public.listings
   set status = 'approved',
       approved_at = coalesce(approved_at, now()),
       expires_at = coalesce(expires_at, now() + interval '30 days')
 where status = 'pending';

-- 3. New rows are live by default -------------------------------------------------------------------------------------------
alter table public.listings alter column status set default 'approved';

-- ===== Migration 010 (same SQL as database/migrations/010-post-images-playground.sql): captions + admin playground =====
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
  if not exists (select 1 from pg_constraint where conname in ('posts_cover_caption_fa_check', 'posts_cover_caption_fa_len')) then
    alter table public.posts add constraint posts_cover_caption_fa_len check (char_length(cover_caption_fa) <= 1000);
  end if;
  if not exists (select 1 from pg_constraint where conname in ('posts_cover_caption_en_check', 'posts_cover_caption_en_len')) then
    alter table public.posts add constraint posts_cover_caption_en_len check (char_length(cover_caption_en) <= 1000);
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

-- ===== Migration 011 (same SQL as database/migrations/011-site-photos.sql): site photos =====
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

-- ===== Migration 012 (same SQL as database/migrations/012-site-photo-captions.sql): longer site photo captions =====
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
  alter table public.site_photos add constraint site_photos_caption_fa_check check (caption_fa is null or char_length(caption_fa) <= 20000);
  alter table public.site_photos add constraint site_photos_caption_en_check check (caption_en is null or char_length(caption_en) <= 20000);
end $$;

-- ===== Migration 013 (same SQL as database/migrations/013-site-photo-sets.sql): site photo sets =====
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

-- ===== Migration 014 (same SQL as database/migrations/014-site-places.sql): photos on cards, admin places, food section =====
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

-- ===== Migration 015 (same SQL as database/migrations/015-contact-requests.sql): contact requests =====
--   public.contact_requests   what visitors send from /contact. PRIVATE: server only (RLS on, no policies, no public view). Admins read it in the Requests tab.
create table if not exists public.contact_requests (
  id          uuid primary key default gen_random_uuid(),
  topic       text not null check (topic in ('question', 'suggestion', 'problem', 'share', 'other')),
  name        text not null check (char_length(name) between 1 and 80),
  email       text check (email is null or char_length(email) <= 120),
  phone       text check (phone is null or char_length(phone) <= 20),
  message     text not null check (char_length(message) between 1 and 2000),
  lang        text not null default 'fa' check (lang in ('fa', 'en')),
  user_id     uuid references auth.users (id) on delete set null,   -- when the sender was logged in
  ip_hash     text,                                                  -- hashed, for spam checks only
  status      text not null default 'new' check (status in ('new', 'read', 'done')),
  admin_note  text check (admin_note is null or char_length(admin_note) <= 500),
  emailed     boolean not null default false,                        -- the notification email was accepted by the mail service
  email_error text check (email_error is null or char_length(email_error) <= 100),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint contact_has_way_to_reply check (email is not null or phone is not null)
);
drop trigger if exists contact_requests_touch on public.contact_requests;
create trigger contact_requests_touch before update on public.contact_requests
  for each row execute function public.post_touch();                 -- sets updated_at (function from migration 006)
create index if not exists contact_requests_status_idx on public.contact_requests (status, created_at desc);
alter table public.contact_requests enable row level security;       -- no policies = nobody but the server (service_role)
revoke all on public.contact_requests from anon, authenticated;
grant usage on schema public to service_role;
grant all on public.contact_requests to service_role;

-- ===== Migration 016 (same SQL as database/migrations/016-forum.sql): forum =====
--   Everyone can READ the forum (public views). Only logged-in members can start a thread, comment or vote, and only through the server.
--   public.forum_threads    conversations (title, Markdown body, category). Server only (RLS on, no policies).
--   public.forum_comments   comments on a thread. Server only.
--   public.forum_votes      one like (+1) or dislike (-1) per member per thread or comment. Server only.
--   public.public_forum_threads / public_forum_comments   the public views: open threads / visible comments only, with the author's FIRST NAME
--      (only when the member shows their name on ads; otherwise empty), like and dislike counts. Never the author's id.

create table if not exists public.forum_threads (
  id               uuid primary key default gen_random_uuid(),
  author_id        uuid references auth.users (id) on delete set null,
  category         text not null check (category in ('question', 'discussion', 'suggestion', 'village', 'other')),
  title            text not null check (char_length(title) between 1 and 150),
  body             text not null check (char_length(body) between 1 and 4000),
  status           text not null default 'open' check (status in ('open', 'removed')),
  pinned           boolean not null default false,
  locked           boolean not null default false,                 -- no new comments (votes still work)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);
drop trigger if exists forum_threads_touch on public.forum_threads;
create trigger forum_threads_touch before update on public.forum_threads
  for each row execute function public.post_touch();               -- sets updated_at (function from migration 006)
create index if not exists forum_threads_list_idx on public.forum_threads (status, pinned desc, last_activity_at desc);

create table if not exists public.forum_comments (
  id         uuid primary key default gen_random_uuid(),
  thread_id  uuid not null references public.forum_threads (id) on delete cascade,
  author_id  uuid references auth.users (id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  status     text not null default 'ok' check (status in ('ok', 'removed')),
  created_at timestamptz not null default now()
);
create index if not exists forum_comments_thread_idx on public.forum_comments (thread_id, created_at);

create table if not exists public.forum_votes (
  user_id     uuid not null references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('thread', 'comment')),
  target_id   uuid not null,
  value       smallint not null check (value in (1, -1)),
  created_at  timestamptz not null default now(),
  primary key (user_id, target_type, target_id)
);
create index if not exists forum_votes_target_idx on public.forum_votes (target_type, target_id);

alter table public.forum_threads  enable row level security;
alter table public.forum_comments enable row level security;
alter table public.forum_votes    enable row level security;
revoke all on public.forum_threads, public.forum_comments, public.forum_votes from anon, authenticated;

create or replace view public.public_forum_threads as
  select t.id, t.category, t.title, t.body,
         case when p.user_id is not null and p.show_on_ads is not false then p.first_name end as author_name,
         t.pinned, t.locked, t.created_at, t.last_activity_at,
         (select count(*) from public.forum_votes v where v.target_type = 'thread' and v.target_id = t.id and v.value = 1)::int  as up,
         (select count(*) from public.forum_votes v where v.target_type = 'thread' and v.target_id = t.id and v.value = -1)::int as down,
         ((select coalesce(sum(v.value), 0) from public.forum_votes v where v.target_type = 'thread' and v.target_id = t.id))::int as score,
         (select count(*) from public.forum_comments c where c.thread_id = t.id and c.status = 'ok')::int as comments
  from public.forum_threads t
  left join public.profiles p on p.user_id = t.author_id
  where t.status = 'open';

create or replace view public.public_forum_comments as
  select c.id, c.thread_id, c.body,
         case when p.user_id is not null and p.show_on_ads is not false then p.first_name end as author_name,
         c.created_at,
         (select count(*) from public.forum_votes v where v.target_type = 'comment' and v.target_id = c.id and v.value = 1)::int  as up,
         (select count(*) from public.forum_votes v where v.target_type = 'comment' and v.target_id = c.id and v.value = -1)::int as down
  from public.forum_comments c
  join public.forum_threads t on t.id = c.thread_id and t.status = 'open'
  left join public.profiles p on p.user_id = c.author_id
  where c.status = 'ok';

revoke all on public.public_forum_threads, public.public_forum_comments from anon, authenticated;
grant select on public.public_forum_threads, public.public_forum_comments to anon, authenticated;

grant usage on schema public to service_role;
grant all on public.forum_threads, public.forum_comments, public.forum_votes to service_role;

-- ===== Migration 017 (same SQL as database/migrations/017-bigger-limits.sql): longer texts, 20 photos =====
-- Only length / count limits change (old CHECK constraints on these columns are replaced); no data is touched.
do $$
declare r record; c record;
begin
  for r in select * from (values
    ('posts', 'body_fa', 'char_length(body_fa) <= 100000'),
    ('posts', 'body_en', 'char_length(body_en) <= 100000'),
    ('posts', 'cover_caption_fa', 'char_length(cover_caption_fa) <= 1000'),
    ('posts', 'cover_caption_en', 'char_length(cover_caption_en) <= 1000'),
    ('site_photos', 'caption_fa', 'char_length(caption_fa) <= 20000'),
    ('site_photos', 'caption_en', 'char_length(caption_en) <= 20000'),
    ('site_places', 'text_fa', 'char_length(text_fa) <= 50000'),
    ('site_places', 'text_en', 'char_length(text_en) <= 50000'),
    ('forum_threads', 'body', 'char_length(body) between 1 and 50000'),
    ('forum_comments', 'body', 'char_length(body) between 1 and 10000'),
    ('playground_pages', 'body', 'char_length(body) <= 200000'),
    ('playground_comments', 'body', 'char_length(body) between 1 and 10000'),
    ('contact_requests', 'message', 'char_length(message) between 1 and 10000'),
    ('listings', 'details', 'char_length(details) <= 10000'),
    ('listings', 'images', 'cardinality(images) <= 20')
  ) as v(t, col, expr)
  loop
    for c in
      select conname from pg_constraint
      where conrelid = format('public.%I', r.t)::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ ('\m' || r.col || '\M')
    loop
      execute format('alter table public.%I drop constraint %I', r.t, c.conname);
    end loop;
    execute format('alter table public.%I add constraint %I check (%s)', r.t, r.t || '_' || r.col || '_len', r.expr);
  end loop;
end $$;

-- ===== Migration 028 (same SQL as database/migrations/028-clear-unconfirmed-password.sql): passwords set by a stranger =====
-- A password chosen before the address was confirmed does not survive the confirmation, and an account whose address changes
-- loses its password and open logins. Confirmed accounts, later passwords and accounts confirmed without a mail are not touched.
-- On an existing site run it AFTER the new site code is deployed. Keep "Confirm email" ON. Why, in full: see the migration file.
create or replace function public.soh_clear_unconfirmed_password() returns trigger language plpgsql set search_path = '' as $$
begin
  new.encrypted_password := null;
  return new;
end $$;
revoke all on function public.soh_clear_unconfirmed_password() from public, anon, authenticated;

-- "create or replace" so a second run works: dropping a trigger needs ownership of the managed Auth table.
create or replace trigger soh_clear_unconfirmed_password before update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null and old.confirmation_sent_at is not null)
  execute function public.soh_clear_unconfirmed_password();

create or replace function public.soh_drop_access_on_email_change() returns trigger language plpgsql set search_path = '' as $$
begin
  new.encrypted_password := null;
  delete from auth.sessions where user_id = new.id;
  return new;
end $$;
revoke all on function public.soh_drop_access_on_email_change() from public, anon, authenticated;

create or replace trigger soh_drop_access_on_email_change before update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.soh_drop_access_on_email_change();
