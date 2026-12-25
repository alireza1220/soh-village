-- Migration 018: Soh dialect words and sentences. Safe to run more than once. Run in Supabase > SQL Editor AFTER migration 017.
--   Everyone can READ (public view). Only logged-in members can add, change or delete their own, and only through the server.
--   An entry is live at once and shows "not confirmed" until an admin confirms it.
--   public.dialect_entries         server only (RLS on, no policies).
--   public.public_dialect_entries  the public view: visible entries only, with the contributor's FIRST NAME (only when the member
--                                  shows their name on ads; otherwise empty). Never the contributor's id.

create table if not exists public.dialect_entries (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid references auth.users (id) on delete set null,
  kind       text not null check (kind in ('word', 'sentence')),
  soh        text not null check (char_length(soh) between 1 and 500),
  meaning_fa text not null default '' check (char_length(meaning_fa) <= 1000),
  meaning_en text not null default '' check (char_length(meaning_en) <= 1000),
  note       text not null default '' check (char_length(note) <= 2000),        -- example, pronunciation, when it is said
  told_by    text not null default '' check (char_length(told_by) <= 100),      -- who says it (with their permission)
  status     text not null default 'ok' check (status in ('ok', 'removed')),
  confirmed  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dialect_entries_meaning check (meaning_fa <> '' or meaning_en <> '')
);
drop trigger if exists dialect_entries_touch on public.dialect_entries;
create trigger dialect_entries_touch before update on public.dialect_entries
  for each row execute function public.post_touch();               -- sets updated_at (function from migration 006)
create index if not exists dialect_entries_list_idx on public.dialect_entries (status, created_at desc);
create index if not exists dialect_entries_author_idx on public.dialect_entries (author_id, created_at);

alter table public.dialect_entries enable row level security;
revoke all on public.dialect_entries from anon, authenticated;

create or replace view public.public_dialect_entries as
  select d.id, d.kind, d.soh, d.meaning_fa, d.meaning_en, d.note, d.told_by, d.confirmed,
         case when p.user_id is not null and p.show_on_ads is not false then p.first_name end as author_name,
         d.created_at
  from public.dialect_entries d
  left join public.profiles p on p.user_id = d.author_id
  where d.status = 'ok';

revoke all on public.public_dialect_entries from anon, authenticated;
grant select on public.public_dialect_entries to anon, authenticated;

grant usage on schema public to service_role;
grant all on public.dialect_entries to service_role;
