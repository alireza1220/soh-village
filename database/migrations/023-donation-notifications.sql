-- Migration 023. Run after 022. Private account inbox and opt-in SMS outbox.
-- Each notification is created within the pledge, receipt or distribution
-- transaction. No phone or beneficiary details are copied into the inbox.
create table if not exists public.notification_settings (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  phone         text check (phone ~ '^09[0-9]{9}$'),
  sms_enabled   boolean not null default false,
  cause_updates boolean not null default true,
  updated_at    timestamptz not null default now(),
  check (not sms_enabled or phone is not null)
);

create table if not exists public.donation_notifications (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  created_at       timestamptz not null default now(),
  kind             text not null check (kind in ('pledge', 'receipt', 'distribution')),
  cause            text not null check (cause in ('families','village')),
  amount_toman     bigint not null check (amount_toman between 1 and 9999999999),
  purpose          text,
  pledge_id        uuid references public.donation_pledges(id) on delete cascade,
  read_at          timestamptz,
  sms_status       text not null default 'off' check (sms_status in ('off','queued','sending','sent','failed','skipped')),
  sms_attempted_at timestamptz,
  sms_sent_at      timestamptz,
  check (
    (kind = 'distribution' and purpose is not null and pledge_id is null) or
    (kind in ('pledge','receipt') and purpose is null and pledge_id is not null)
  )
);
create index if not exists donation_notifications_inbox_idx
  on public.donation_notifications (user_id, created_at desc, id desc);
create index if not exists donation_notifications_queue_idx
  on public.donation_notifications (created_at, id) where sms_status = 'queued';

create table if not exists public.donation_sms_verifications (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  phone      text not null check (phone ~ '^09[0-9]{9}$'),
  code_hash  text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  attempts   int not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now()
);
-- Keep rate limits when a code is consumed or the account is deleted. Old
-- requests are pruned on the next request. Never store the code itself.
create table if not exists public.donation_sms_requests (
  user_id      uuid not null,
  phone_hash   bytea not null,
  requested_at timestamptz not null
);

alter table public.notification_settings enable row level security;
alter table public.donation_notifications enable row level security;
alter table public.donation_sms_verifications enable row level security;
alter table public.donation_sms_requests enable row level security;
revoke all on public.notification_settings, public.donation_notifications,
  public.donation_sms_verifications, public.donation_sms_requests from public, anon, authenticated, service_role;
grant select, insert (user_id, phone, sms_enabled, cause_updates), update (user_id, phone, sms_enabled, cause_updates)
  on public.notification_settings to service_role;
grant select, update (read_at, sms_status, sms_attempted_at, sms_sent_at)
  on public.donation_notifications to service_role;
grant delete, select (user_id, code_hash) on public.donation_sms_verifications to service_role;

-- A phone change must never redirect earlier alerts to the new number.
-- The worker also checks consent again after claiming each queued row.
create or replace function public.soh_update_notification_settings() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  new.updated_at := now();
  update public.donation_notifications set sms_status = 'skipped'
    where user_id = old.user_id and sms_status = 'queued'
      and (not new.sms_enabled or old.phone is distinct from new.phone
           or (not new.cause_updates and kind = 'distribution'));
  return new;
end;
$$;
revoke all on function public.soh_update_notification_settings() from public, anon, authenticated, service_role;
drop trigger if exists soh_notification_settings_change on public.notification_settings;
create trigger soh_notification_settings_change before update on public.notification_settings
  for each row execute function public.soh_update_notification_settings();

-- Cancel an outstanding challenge on an explicit opt-out, even if SMS was
-- already disabled. Changes to cause preferences alone keep the code valid.
create or replace function public.soh_cancel_sms_verification() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  delete from public.donation_sms_verifications where user_id = new.user_id;
  return null;
end;
$$;
revoke all on function public.soh_cancel_sms_verification() from public, anon, authenticated, service_role;
drop trigger if exists soh_cancel_sms_code on public.notification_settings;
create trigger soh_cancel_sms_code after insert or update of sms_enabled on public.notification_settings
  for each row when (not new.sms_enabled) execute function public.soh_cancel_sms_verification();

-- Check the recipient's settings while creating each event. A missing settings
-- row means web notifications only. Enabling SMS later never queues old events.
create or replace function public.soh_apply_notification_settings() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  prefs public.notification_settings%rowtype;
begin
  select * into prefs from public.notification_settings where user_id = new.user_id for share;
  if new.kind = 'distribution' and prefs.cause_updates is false then return null; end if;
  new.sms_status := case when prefs.sms_enabled then 'queued' else 'off' end;
  return new;
end;
$$;
revoke all on function public.soh_apply_notification_settings() from public, anon, authenticated, service_role;
drop trigger if exists soh_notification_preferences on public.donation_notifications;
create trigger soh_notification_preferences before insert on public.donation_notifications
  for each row execute function public.soh_apply_notification_settings();

create or replace function public.soh_notify_pledge() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.coordinator_id is not null then
      insert into public.donation_notifications (user_id, kind, cause, amount_toman, pledge_id)
        values (new.coordinator_id, 'pledge', new.cause, new.amount_toman, new.id);
    end if;
  elsif new.status = 'received' and old.status = 'pledged' and new.donor_id is not null then
    insert into public.donation_notifications (user_id, kind, cause, amount_toman, pledge_id)
      values (new.donor_id, 'receipt', new.cause, new.amount_toman, new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.soh_notify_pledge() from public, anon, authenticated, service_role;
drop trigger if exists soh_pledge_notification on public.donation_pledges;
create trigger soh_pledge_notification after insert or update of status on public.donation_pledges
  for each row execute function public.soh_notify_pledge();

create or replace function public.soh_notify_distribution() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  insert into public.donation_notifications (user_id, kind, cause, amount_toman, purpose)
    select distinct donor_id, 'distribution', new.cause, new.amount_toman, new.purpose
      from public.donation_pledges
      where status = 'received' and cause = new.cause and donor_id is not null;
  return null;
end;
$$;
revoke all on function public.soh_notify_distribution() from public, anon, authenticated, service_role;
drop trigger if exists soh_distribution_notification on public.donation_distributions;
create trigger soh_distribution_notification after insert on public.donation_distributions
  for each row execute function public.soh_notify_distribution();

-- Reserve the rate budget and replace the current challenge atomically.
-- A single writer ensures a phone shared across accounts cannot race the cap.
create or replace function public.request_donation_sms(p_user_id uuid, p_phone text, p_hash text) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
declare
  requested timestamptz;
  digest bytea;
begin
  if p_user_id is null or p_phone is null or p_phone !~ '^09[0-9]{9}$'
     or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  lock table public.donation_sms_requests in share row exclusive mode;
  requested := clock_timestamp();
  digest := sha256(convert_to(p_phone, 'UTF8'));
  delete from public.donation_sms_requests where requested_at <= requested - interval '1 hour';
  if exists (
    select from public.donation_sms_requests
      where (user_id = p_user_id or phone_hash = digest) and requested_at > requested - interval '60 seconds'
  ) or (select count(*) from public.donation_sms_requests where phone_hash = digest) >= 5 then
    return false;
  end if;
  -- Request, verification and opt-out lock the settings row before the code.
  insert into public.notification_settings (user_id) values (p_user_id) on conflict (user_id) do nothing;
  perform 1 from public.notification_settings where user_id = p_user_id for update;
  delete from public.donation_sms_verifications where expires_at <= requested;
  insert into public.donation_sms_requests (user_id, phone_hash, requested_at) values (p_user_id, digest, requested);
  insert into public.donation_sms_verifications (user_id, phone, code_hash, expires_at, created_at)
    values (p_user_id, p_phone, p_hash, requested + interval '5 minutes', requested)
    on conflict (user_id) do update set phone = excluded.phone, code_hash = excluded.code_hash,
      expires_at = excluded.expires_at, created_at = excluded.created_at, attempts = 0;
  return true;
end;
$$;
revoke all on function public.request_donation_sms(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.request_donation_sms(uuid, text, text) to service_role;

create or replace function public.verify_donation_sms(p_user_id uuid, p_hash text) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
declare
  challenge public.donation_sms_verifications%rowtype;
begin
  perform 1 from public.notification_settings where user_id = p_user_id for update;
  select * into challenge from public.donation_sms_verifications where user_id = p_user_id for update;
  if not found or challenge.attempts >= 5 or challenge.expires_at <= clock_timestamp() then return false; end if;
  if challenge.code_hash is distinct from p_hash then
    update public.donation_sms_verifications set attempts = attempts + 1 where user_id = p_user_id;
    return false;
  end if;
  insert into public.notification_settings (user_id, phone, sms_enabled)
    values (p_user_id, challenge.phone, true)
    on conflict (user_id) do update set phone = excluded.phone, sms_enabled = true;
  delete from public.donation_sms_verifications where user_id = p_user_id;
  return true;
end;
$$;
revoke all on function public.verify_donation_sms(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.verify_donation_sms(uuid, text) to service_role;
