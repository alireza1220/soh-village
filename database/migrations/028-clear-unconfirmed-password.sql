-- Migration 028: nobody keeps a password to your account because they used your address first. Safe to run more than once.
-- Run in Supabase > SQL Editor AFTER the new site code is deployed: the old "Create account" form asks for a password, which this
-- would silently throw away.
--
-- Why (1): anyone can sign up with YOUR address and THEIR password before you do. Supabase keeps that password, so once the address
-- is confirmed (one tap on the confirmation mail is enough) they can log in to your account. Email login links and "forgot
-- password" already drop such a password; the sign-up confirmation link does not. The first trigger does.
-- Why (2): the public Auth API also lets someone move THEIR account to your address. One tap on that mail and you would be inside
-- an account they still have the password to. The second trigger drops the password and the open logins when an address changes.
-- The site itself offers no email change.
--
-- Not touched:
--   accounts that are already confirmed: nothing is wiped when you run this. Check Authentication > Users for any you doubt.
--   passwords set or changed after the confirmation.
--   accounts confirmed without a confirmation mail ("Confirm email" off, or added in the dashboard with auto-confirm):
--   the first trigger only acts when such a mail had been sent.
-- Also: confirming a waiting sign-up by hand in the dashboard drops its password, and changing someone's address in the dashboard
-- drops their password and logs them out. That person uses an email link or "forgot password".
-- Keep "Confirm email" ON: with it off a stranger can register your address with nothing to confirm.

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
