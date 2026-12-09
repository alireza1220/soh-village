-- Migration 016: the Forum. Safe to run more than once. Run in Supabase > SQL Editor AFTER migration 015.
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
