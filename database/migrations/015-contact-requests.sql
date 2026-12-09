-- Migration 015: the Contact us page. Safe to run more than once. Run in Supabase > SQL Editor AFTER migration 014.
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
