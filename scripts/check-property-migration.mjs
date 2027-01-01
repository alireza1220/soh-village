// Optional SQL integration check. Uses a disposable, in-memory PostgreSQL database.
//   temp=$(mktemp -d)
//   npm install --prefix "$temp" --no-save --ignore-scripts @electric-sql/pglite@0.6.4
//   node scripts/check-property-migration.mjs "$temp"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

if (!process.argv[2]) throw new Error("Pass the temporary npm prefix containing @electric-sql/pglite");
const { PGlite } = createRequire(resolve(process.argv[2], "package.json"))("@electric-sql/pglite");
const db = new PGlite();
const sql = readFileSync(new URL("../database/migrations/025-my-property.sql", import.meta.url), "utf8");
async function install() {
  // The editor may create triggers on auth.users without owning the Auth table.
  await db.exec("set role property_installer");
  try {
    await db.exec(sql);
  } catch (error) {
    await db.exec("rollback");
    throw error;
  } finally {
    await db.exec("reset role");
  }
}

async function count(from, expected) {
  const { rows } = await db.query("select count(*) as total from " + from);
  assert.equal(rows[0].total, expected, from);
}

async function checkGrants() {
  const expected = {
    property_usernames: "INSERT,SELECT",
    private_properties: "DELETE,INSERT,SELECT,UPDATE",
    property_shares: "DELETE,INSERT,SELECT",
    property_cleanup: "DELETE,INSERT,SELECT",
    property_inbox: "SELECT",
    property_access: "SELECT",
  };
  for (const [name, privileges] of Object.entries(expected)) {
    const { rows } = await db.query(`
      select relkind, relrowsecurity, reloptions, grantee::regrole::text as role, privilege_type
      from pg_class cross join lateral aclexplode(relacl)
      where oid = $1::regclass and grantee <> relowner
    `, ["public." + name]);
    assert.equal(rows.map((r) => r.privilege_type).sort().join(), privileges, name);
    assert.ok(rows.every((r) => r.role === "service_role"), name);
    if (rows[0].relkind === "v") assert.ok(rows[0].reloptions.includes("security_invoker=true"), name);
    else assert.ok(rows[0].relrowsecurity, name);
  }
  await count(`pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'private_property_files' and permissive = 'RESTRICTIVE' and cmd = 'ALL'
    and roles @> array['anon', 'authenticated']::name[]`, 1);
  const signature = "public.property_attempt(text,text,uuid,integer,integer)";
  for (const role of ["anon", "authenticated", "service_role"]) {
    const { rows } = await db.query("select has_function_privilege($1::name, $2::text, 'execute') as allowed", [role, signature]);
    assert.equal(rows[0].allowed, role === "service_role", role + " write budget");
    await db.exec("set role " + role);
    await count("storage.objects where bucket_id = 'listing-images'", 1);
    await count("storage.objects where bucket_id = 'property-images'", role === "service_role" ? 1 : 0);
    if (role !== "service_role") {
      await assert.rejects(db.query("insert into storage.objects values (gen_random_uuid(), 'property-images')"), { code: "42501" });
      for (const name of Object.keys(expected)) {
        await assert.rejects(db.query("select * from public." + name), { code: "42501" });
      }
    }
    await db.exec("reset role");
  }
}

try {
  // Simulate the existing Auth, Storage and rate_events interfaces and default grants.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role supabase_auth_admin;
    create role property_installer;
    grant usage, create on schema public to property_installer;
    create schema auth;
    create table auth.users (id uuid primary key, deleted_at timestamptz);
    alter table auth.users owner to supabase_auth_admin;
    grant usage on schema auth to supabase_auth_admin, property_installer;
    grant select, update, references, trigger on auth.users to property_installer;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key, bucket_id text);
    grant usage on schema storage to property_installer, anon, authenticated, service_role;
    grant select, insert, update on storage.buckets to property_installer;
    alter table storage.objects owner to property_installer;
    -- The property policy must still restrict this bucket alongside a permissive policy.
    grant select, insert on storage.objects to anon, authenticated, service_role;
    create policy other_files on storage.objects for all to anon, authenticated using (true) with check (true);
    insert into storage.objects values (gen_random_uuid(), 'listing-images'), (gen_random_uuid(), 'property-images');
    create table public.rate_events (
      id bigint generated always as identity primary key, ip_hash text not null, user_id uuid,
      kind text not null, created_at timestamptz not null default now()
    );
    alter table public.rate_events enable row level security;
    grant all on public.rate_events to service_role;
    grant all on sequence public.rate_events_id_seq to service_role;
    alter default privileges for role property_installer in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges for role property_installer in schema public grant all on functions to anon, authenticated, service_role;
    create function pg_temp.uid(i integer) returns uuid language sql as $$ select lpad(i::text, 32, '0')::uuid $$;
  `);
  await assert.rejects(install(), /enable row level security on storage.objects/i);
  await count("storage.buckets where id = 'property-images'", 0);
  await db.exec("alter table storage.objects enable row level security");
  await install();
  await checkGrants();
  await count("storage.buckets where id = 'property-images' and not public and file_size_limit = 614400", 1);
  // Six owners, each with 20 properties. Property 1 has 20 recipients. Member 30 has 100 incoming shares.
  await db.exec(`
    insert into auth.users(id) select pg_temp.uid(i) from generate_series(1, 40) i;
    set role service_role;
    insert into property_usernames(user_id, username)
      select pg_temp.uid(i), 'member' || i from generate_series(1, 40) i;
    insert into private_properties(id, owner_id, title)
      select pg_temp.uid(i), pg_temp.uid((i-1)/20 + 1), 'ملک ' || i from generate_series(1, 120) i;
    insert into property_shares(property_id, recipient_id)
      select pg_temp.uid(1), pg_temp.uid(i) from generate_series(2, 21) i;
    insert into property_shares(property_id, recipient_id)
      select pg_temp.uid(i), pg_temp.uid(30) from generate_series(2, 101) i;
  `);
  await count("property_access", 120);
  await count("property_inbox", 120);
  await assert.rejects(db.query("insert into private_properties(owner_id, title) values(pg_temp.uid(1), 'extra')"), /too_many/);
  await assert.rejects(db.query("insert into property_shares values(pg_temp.uid(1), pg_temp.uid(22))"), /too_many_shares/);
  await assert.rejects(db.query("insert into property_shares values(pg_temp.uid(102), pg_temp.uid(30))"), /share_failed/);
  console.log("PASS migration, views and quotas");

  const attach = "update private_properties set images = array['abcdefghijklmn.jpg', 'abcdefghijklno.webp'] where id = pg_temp.uid(1)";
  await assert.rejects(db.query(attach), /missing upload/);
  await db.exec(`
    insert into property_cleanup(path, created_at) values
      (pg_temp.uid(1)::text || '/abcdefghijklmn.jpg', now()),
      (pg_temp.uid(1)::text || '/abcdefghijklno.webp', now() - interval '11 minutes');
  `);
  // One expired reservation must roll back the entire edit, including the earlier reservation.
  await assert.rejects(db.query(attach), /missing upload/);
  await count("private_properties where id = pg_temp.uid(1) and revision = 0 and cardinality(images) = 0", 1);
  await count("property_cleanup", 2);
  await db.exec(`
    delete from property_cleanup where path = pg_temp.uid(1)::text || '/abcdefghijklno.webp';
    insert into property_cleanup(path) values (pg_temp.uid(1)::text || '/abcdefghijklno.webp');
    ${attach};
  `);
  await count("property_cleanup", 0);
  await db.exec("update private_properties set images = array['abcdefghijklmn.jpg'] where id = pg_temp.uid(1); reset role;");
  await install();
  await checkGrants();
  await db.exec("set role service_role");
  await count("private_properties", 120);
  await count("property_inbox", 120);
  await count("private_properties where id = pg_temp.uid(1) and revision = 2 and images = array['abcdefghijklmn.jpg']", 1);
  await count("property_cleanup where path = pg_temp.uid(1)::text || '/abcdefghijklno.webp'", 1);
  console.log("PASS image reservations, revision and repeat installation with existing records");

  // Each accepted attempt uses one IP slot and one user slot. A refusal uses neither.
  for (const [user, allowed] of [[1, true], [1, true], [1, false], [2, true], [2, true], [3, true], [4, false]]) {
    const { rows } = await db.query("select * from public.property_attempt('property_share', 'local', pg_temp.uid($1), 5, 2)", [user]);
    assert.deepEqual(rows, [{ allowed }]);
  }
  await count("rate_events where kind = 'property_share' and ip_hash = 'local' and user_id is null", 5);
  await count("rate_events where user_id = pg_temp.uid(1)", 2);
  await count("rate_events", 10);
  console.log("PASS shared IP and per-user rate budgets");

  await db.exec(`
    reset role;
    set role supabase_auth_admin;
    delete from auth.users where id = pg_temp.uid(2);
    reset role;
  `);
  await count("property_shares where recipient_id = pg_temp.uid(2)", 0);
  await count("property_inbox", 99);
  await db.exec(`
    set role supabase_auth_admin;
    update auth.users set deleted_at = now() where id = pg_temp.uid(1);
    reset role;
  `);
  await count("property_usernames", 38);
  await count("property_inbox", 61);
  await count("private_properties", 80);
  await count("property_cleanup", 2);
  // A write started before Auth soft deletion must not recreate records for the retained user row.
  await db.exec("set role service_role");
  await assert.rejects(db.query("insert into private_properties(owner_id, title) values(pg_temp.uid(1), 'late')"), { code: "23503" });
  await assert.rejects(db.query("insert into property_usernames values(pg_temp.uid(1), 'late')"), { code: "23503" });
  await db.exec(`
    insert into property_cleanup(path) values(pg_temp.uid(101)::text || '/abcdefghijklmn.jpg');
    update private_properties set images = array['abcdefghijklmn.jpg'] where id = pg_temp.uid(101);
    reset role;
    set role supabase_auth_admin;
    delete from auth.users where id = pg_temp.uid(6);
    reset role;
  `);
  await count("private_properties", 60);
  await count("property_inbox", 60);
  await count("property_cleanup", 3);
  console.log("PASS soft and hard account deletion, share cascades and image removal queue");
  await db.exec("alter table auth.users drop column deleted_at cascade");
  await install();
  await db.exec(`
    insert into auth.users values(pg_temp.uid(41));
    set role service_role;
    insert into property_usernames values(pg_temp.uid(41), 'member41');
    insert into private_properties(owner_id, title) values(pg_temp.uid(41), 'House');
  `);
  await count("private_properties where owner_id = pg_temp.uid(41)", 1);
  console.log("PASS installation without auth.users.deleted_at");
} finally {
  await db.close();
}
