-- My Property. Run in Supabase SQL Editor. Safe to repeat, including with existing records.
begin;

-- Independent of profiles: a member can choose a username without an ad seller's contact details.
-- Lowercase is canonical. The server only ever inserts a name, and never reassigns a grant by name.
create table if not exists public.property_usernames (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text collate "C" not null unique check (username ~ '^[a-z][a-z0-9_]{2,23}$')
);

create table if not exists public.private_properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) > 0 and char_length(title) <= 100),
  specification text not null default '' check (char_length(specification) <= 500),
  details text not null default '' check (char_length(details) <= 4000),
  lat double precision,
  lon double precision,
  check ((lat is null) = (lon is null) and lat between -90 and 90 and lon between -180 and 180),
  images text[] not null default '{}' check (cardinality(images) <= 10),
  revision integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists private_properties_owner_idx on public.private_properties (owner_id, created_at desc);

create table if not exists public.property_shares (
  property_id uuid not null references public.private_properties(id) on delete cascade,
  recipient_id uuid not null references public.property_usernames(user_id) on delete cascade,
  primary key (property_id, recipient_id)
);
create index if not exists property_shares_recipient_idx on public.property_shares (recipient_id);

-- No FK here. The deletion work must outlive the property and the Auth account.
create table if not exists public.property_cleanup (
  path text primary key check (path ~ '^[0-9a-f-]{36}/[a-z0-9]{10,16}\.(webp|jpg)$'),
  created_at timestamptz not null default now()
);
create index if not exists property_cleanup_time_idx on public.property_cleanup (created_at);

alter table public.property_usernames enable row level security;
alter table public.private_properties enable row level security;
alter table public.property_shares enable row level security;
alter table public.property_cleanup enable row level security;
revoke all on public.property_usernames, public.private_properties, public.property_shares, public.property_cleanup
  from public, anon, authenticated, service_role;
grant select, insert on public.property_usernames to service_role;
grant select, insert, update, delete on public.private_properties to service_role;
grant select, insert, delete on public.property_shares, public.property_cleanup to service_role;

-- Resolve access and read data in one snapshot. Neither view is a public API.
create or replace view public.property_inbox with (security_invoker = true) as
  select p.id, p.title, p.specification, p.details, p.lat, p.lon, p.images, p.created_at,
         s.recipient_id, u.username as owner_username
  from public.property_shares s
  join public.private_properties p on p.id = s.property_id
  join public.property_usernames u on u.user_id = p.owner_id;

create or replace view public.property_access with (security_invoker = true) as
  select s.property_id, p.owner_id, s.recipient_id, u.username
  from public.property_shares s
  join public.private_properties p on p.id = s.property_id
  join public.property_usernames u on u.user_id = s.recipient_id;

revoke all on public.property_inbox, public.property_access from public, anon, authenticated, service_role;
grant select on public.property_inbox, public.property_access to service_role;

-- Count a write and reserve both budgets before resolving a username, even
-- when attempts overlap. Reuse the site's hourly rate log and cleanup job.
create or replace function public.property_attempt(
  p_kind text, p_ip text, p_user uuid, p_ip_limit integer, p_user_limit integer
) returns table(allowed boolean)
language plpgsql set search_path = '' as $$
declare
  since timestamptz := now() - interval '1 hour';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_kind || p_ip, 28));
  perform pg_advisory_xact_lock(hashtextextended(p_kind || p_user::text, 29));
  if (select count(*) from public.rate_events where kind = p_kind and ip_hash = p_ip
        and user_id is null and created_at >= since) >= p_ip_limit
     or (select count(*) from public.rate_events where kind = p_kind and user_id = p_user
        and created_at >= since) >= p_user_limit then
    return query select false;
    return;
  end if;
  insert into public.rate_events(ip_hash, user_id, kind)
    values (p_ip, null, p_kind), (p_ip, p_user, p_kind);
  return query select true;
end $$;
revoke all on function public.property_attempt(text,text,uuid,integer,integer) from public, anon, authenticated;
grant execute on function public.property_attempt(text,text,uuid,integer,integer) to service_role;

-- Serialize inserts within a single quota, including requests arriving together.
create or replace function public.property_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'private_properties' then
    perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 25));
    if (select count(*) from public.private_properties where owner_id = new.owner_id) >= 20 then
      raise exception 'too_many' using errcode = '23514';
    end if;
  else
    perform pg_advisory_xact_lock(hashtextextended(new.property_id::text, 26));
    if (select count(*) from public.property_shares where property_id = new.property_id) >= 20 then
      raise exception 'too_many_shares' using errcode = '23514';
    end if;
    -- Bound the recipient's inbox as well as the owner's outgoing grants.
    perform pg_advisory_xact_lock(hashtextextended(new.recipient_id::text, 27));
    if (select count(*) from public.property_shares where recipient_id = new.recipient_id) >= 100 then
      raise exception 'share_failed' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.property_limit() from public, anon, authenticated;

drop trigger if exists property_count on public.private_properties;
create trigger property_count before insert on public.private_properties
  for each row execute function public.property_limit();
drop trigger if exists property_share_count on public.property_shares;
create trigger property_share_count before insert on public.property_shares
  for each row execute function public.property_limit();

-- Reserve a random path in property_cleanup before upload. Attaching it cancels
-- cleanup atomically. Interrupted uploads, removals and Auth cascades all leave
-- durable work for the Storage API. Never delete storage.objects rows directly.
-- The Auth cascade may run as supabase_auth_admin, hence the fixed-path definer.
create or replace function public.property_files() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  kept text[] := '{}';
  file_name text;
begin
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    kept := new.images;
    foreach file_name in array kept loop
      if not (file_name = any(old.images)) then
        delete from public.property_cleanup
          where path = old.id::text || '/' || file_name and created_at > now() - interval '10 minutes';
        if not found then
          raise exception 'missing upload' using errcode = '23514';
        end if;
      end if;
    end loop;
  end if;
  foreach file_name in array old.images loop
    if not (file_name = any(kept)) then
      insert into public.property_cleanup(path) values (old.id::text || '/' || file_name)
        on conflict (path) do nothing;
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.property_files() from public, anon, authenticated;
drop trigger if exists property_files_changed on public.private_properties;
create trigger property_files_changed before update or delete on public.private_properties
  for each row execute function public.property_files();

-- Hard deletes use the FKs above. Supabase Auth can also retain a tombstone
-- and set deleted_at. In that case run the same cascades for this feature.
-- Lock the live account until insertion commits. A soft delete either waits
-- and includes the new row in cleanup, or wins first and prevents insertion.
create or replace function public.property_active_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid;
begin
  if tg_table_name = 'private_properties' then
    member_id := new.owner_id;
  else
    member_id := new.user_id;
  end if;
  perform 1 from auth.users where id = member_id and deleted_at is null for share;
  if not found then raise exception 'inactive account' using errcode = '23503'; end if;
  return new;
end $$;
revoke all on function public.property_active_account() from public, anon, authenticated;
create or replace function public.property_account_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.private_properties where owner_id = old.id;
  delete from public.property_usernames where user_id = old.id;
  return new;
end $$;
revoke all on function public.property_account_deleted() from public, anon, authenticated;
drop trigger if exists property_active_account on public.private_properties;
drop trigger if exists property_active_account on public.property_usernames;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'auth' and table_name = 'users' and column_name = 'deleted_at') then
    create trigger property_active_account before insert on public.private_properties
      for each row execute function public.property_active_account();
    create trigger property_active_account before insert on public.property_usernames
      for each row execute function public.property_active_account();
    -- TRIGGER is enough for replacement. DROP would require owning the managed Auth table on reruns.
    create or replace trigger property_account_deleted after update of deleted_at on auth.users
      for each row when (old.deleted_at is null and new.deleted_at is not null)
      execute function public.property_account_deleted();
  end if;
end $$;

-- Policies have no effect if RLS is off. Avoid silently publishing private
-- files or changing the global settings of other buckets in that case.
do $$
begin
  if not exists (select 1 from pg_class where oid = 'storage.objects'::regclass and relrowsecurity) then
    raise exception 'Enable row level security on storage.objects before installing My Property.';
  end if;
end $$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('property-images', 'property-images', false, 614400, array['image/jpeg','image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                                 allowed_mime_types = excluded.allowed_mime_types;
-- A future broad allow policy on a different bucket must not open this one.
drop policy if exists private_property_files on storage.objects;
create policy private_property_files on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'property-images') with check (bucket_id <> 'property-images');

notify pgrst, 'reload schema';
commit;
