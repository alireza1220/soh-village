-- Migration 022. Private donation pledges, safe to run again after 021.
-- A pledge is an offer. Only the designated coordinator can record receiving
-- the full amount in person or close the offer without a receipt.
create table if not exists public.donation_pledges (
  id            uuid primary key,  -- random retry key supplied by the donor's browser
  cause         text not null check (cause in ('families', 'village')),
  amount_toman  bigint not null check (amount_toman between 1 and 9999999999),
  phone         text not null check (phone ~ '^09[0-9]{9}$'),
  status        text not null default 'pledged' check (status in ('pledged', 'received', 'closed')),
  created_at    timestamptz not null default now(),
  resolved_at   timestamptz,
  resolved_by   uuid, -- preserve the coordinator's ID even if the auth account is retired
  constraint donation_resolution check (
    (status = 'pledged' and resolved_at is null and resolved_by is null) or
    (status in ('received', 'closed') and resolved_at is not null and resolved_by is not null)
  )
);
-- A visitor can pledge without an account. The server supplies both identities.
-- Account deletion disconnects private contact history from that account.
alter table public.donation_pledges
  add column if not exists donor_id uuid references auth.users(id) on delete set null,
  add column if not exists coordinator_id uuid references auth.users(id) on delete set null;
create index if not exists donation_pledges_status_idx
  on public.donation_pledges (status, created_at desc, id desc);
create index if not exists donation_pledges_donors_idx on public.donation_pledges (cause, donor_id)
  where status = 'received' and donor_id is not null;

-- No public view or client policies. Server inserts cannot set a receipt,
-- and resolving a pledge cannot change the amount, cause or phone number.
alter table public.donation_pledges enable row level security;
revoke all on public.donation_pledges from public, anon, authenticated, service_role;
grant usage on schema public to service_role;
grant select, insert (id, cause, amount_toman, phone, donor_id, coordinator_id), update (status, resolved_at, resolved_by)
  on public.donation_pledges to service_role;

-- A finalized receipt may already fund a distribution. Preserve its amount,
-- cause, month and outcome even if a caller omits the route's status filter.
create or replace function public.soh_guard_final_pledge() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'This pledge has already been resolved' using errcode = '23514';
end;
$$;
revoke all on function public.soh_guard_final_pledge() from public, anon, authenticated, service_role;
drop trigger if exists soh_guard_final_pledge on public.donation_pledges;
create trigger soh_guard_final_pledge
  before update of status, resolved_at, resolved_by, cause, amount_toman on public.donation_pledges
  for each row when (old.status <> 'pledged') execute function public.soh_guard_final_pledge();

-- No recipient names, free text, contact details or links to individual donors.
-- The server can only append through the checked function below.
create table if not exists public.donation_distributions (
  id            uuid primary key,
  cause         text not null,
  amount_toman  bigint not null check (amount_toman between 1 and 9999999999),
  purpose       text not null,
  recorded_by   uuid not null,
  created_at    timestamptz not null default now(),
  constraint donation_purpose check (
    (cause = 'families' and purpose in ('food', 'health', 'education', 'essentials')) or
    (cause = 'village' and purpose in ('water', 'repairs', 'public_spaces', 'heritage'))
  )
);
alter table public.donation_distributions enable row level security;
revoke all on public.donation_distributions from public, anon, authenticated, service_role;

create or replace function public.record_soh_distribution(
  p_id uuid, p_cause text, p_amount_toman bigint, p_purpose text, p_recorded_by uuid
) returns text
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
declare
  previous public.donation_distributions%rowtype;
  received numeric;
  spent numeric;
begin
  -- This low-volume ledger has one writer at a time. After waiting for another
  -- writer, the queries below see its commit under PostgREST's READ COMMITTED.
  -- Reports can still read, and newly resolved pledges can only add funds.
  lock table public.donation_distributions in share row exclusive mode;
  select * into previous from public.donation_distributions where id = p_id;
  if found then
    if previous.cause = p_cause and previous.amount_toman = p_amount_toman
       and previous.purpose = p_purpose and previous.recorded_by = p_recorded_by then
      return 'ok';
    end if;
    return 'conflict';
  end if;

  select coalesce(sum(amount_toman), 0) into received
    from public.donation_pledges where status = 'received' and cause = p_cause;
  select coalesce(sum(amount_toman), 0) into spent
    from public.donation_distributions where cause = p_cause;
  if p_amount_toman > received - spent then
    return 'insufficient_funds';
  end if;
  insert into public.donation_distributions (id, cause, amount_toman, purpose, recorded_by)
    values (p_id, p_cause, p_amount_toman, p_purpose, p_recorded_by);
  return 'ok';
end;
$$;
revoke all on function public.record_soh_distribution(uuid, text, bigint, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.record_soh_distribution(uuid, text, bigint, text, uuid) to service_role;

-- The only report shape is a monthly aggregate. Use the date a contribution
-- was received in Iran, even if it was pledged in an earlier month.
create or replace function public.soh_donation_report() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  with movements as (
    select resolved_at as happened_at, cause, 'received'::text as purpose, amount_toman
      from public.donation_pledges where status = 'received'
    union all
    select created_at, cause, purpose, amount_toman from public.donation_distributions
  ), totals as (
    select to_char(happened_at at time zone 'Asia/Tehran', 'YYYY-MM') as month,
           cause, purpose, sum(amount_toman) as amount_toman
      from movements group by 1, 2, 3
  )
  select coalesce(jsonb_agg(to_jsonb(totals) order by month desc, cause, purpose), '[]'::jsonb)
    from totals;
$$;
revoke all on function public.soh_donation_report() from public, anon, authenticated, service_role;
grant execute on function public.soh_donation_report() to service_role;
