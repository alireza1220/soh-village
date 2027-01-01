// Run node scripts/test-property.mjs. Starts a private copy of Next on 3233 and the fake Supabase on 54389.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP = "http://localhost:3233";
const MOCK = "http://localhost:54389";
const ENV = {
  NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "svc-key", ADMIN_API_KEY: "local-test-admin-key-0123456789",
  IP_HASH_SALT: "local", CRON_SECRET: "local-cron",
};
const JPEG = readFileSync(join(ROOT, "public/photos/opening.jpg"));
const fields = { title: "باغ من", specification: "500 m²", details: "Private orchard note", lat: 33.44, lon: 51.45 };
const exampleId = "bbbbbbbb-0000-4000-8000-111111111111";
const procs = [];
let dir, log = "", passed = 0, failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed++;
  else { failed++; console.error("  FAIL", name, detail); }
}

// Keep dev state, server ports and credentials independent of other tests and the developer's app.
function clone() {
  dir = mkdtempSync(join(tmpdir(), "soh-test-property-"));
  for (const name of readdirSync(ROOT)) {
    if (name.startsWith(".env") || [".next", ".git", "tsconfig.tsbuildinfo"].includes(name)) continue;
    const flag = name === "node_modules" && process.platform === "darwin" ? "-Rc" : "-R";
    execFileSync("cp", [flag, join(ROOT, name), join(dir, name)]);
  }
  return dir;
}
async function start(cwd, args, env, url) {
  const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  procs.push(child);
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => { log += chunk; });
  const end = Date.now() + 180000;
  while (Date.now() < end && child.exitCode === null) {
    try { if ((await fetch(url)).status < 500) return; } catch {}
    await sleep(500);
  }
  throw new Error("Server did not start at " + url + "\n" + log.slice(-1500));
}
function stop() {
  for (const p of procs) { try { process.kill(-p.pid, "SIGTERM"); } catch {} }
  if (dir) rmSync(dir, { recursive: true, force: true });
}
process.on("SIGINT", () => { stop(); process.exit(130); });
process.on("SIGTERM", () => { stop(); process.exit(143); });

const mock = async (path) => (await fetch(MOCK + "/__admin/" + path)).json();
const dump = () => mock("dump");
const anon = (path, actor) => fetch(MOCK + path, { headers: { apikey: "anon-key", ...(actor ? { Authorization: "Bearer " + actor.token } : {}) } });
async function member(label, role = "user") {
  const email = label + "@example.com";
  const row = await mock((role === "none" ? "mkuser?" : "mkprofile?") + new URLSearchParams({
    email, role, family: "PrivateFamily" + label, phone: "09120005555", address: "Private Street",
  }));
  return { label, email, id: row.user_id ?? row.id, token: "tok-" + email };
}

// Every response, including errors and the raw photo, must be private. Avoid printing image bytes on failure.
async function api(actor, body, status = 200, code) {
  const upload = body instanceof FormData;
  const action = upload ? "upload" : body.action;
  const title = (actor?.label ?? "guest") + " " + action + " -> " + status;
  const headers = upload ? {} : { "Content-Type": "application/json" };
  if (actor) headers.Authorization = "Bearer " + actor.token;
  const r = await fetch(APP + "/api/my/property", { method: "POST", headers, body: upload ? body : JSON.stringify(body) });
  const cache = r.headers.get("cache-control") ?? "";
  check(title + " private", /private/i.test(cache) && /no-store/i.test(cache), cache);
  if (r.headers.get("content-type")?.startsWith("image/")) {
    const bytes = Buffer.from(await r.arrayBuffer());
    check(title + " authorized JPEG", status === 200 && r.status === 200 && action === "image" && bytes.equals(JPEG));
    return {};
  }
  const data = await r.json();
  check(title, r.status === status && (status === 200 ? data.ok === true && action !== "image" : !!data.error), [r.status, data.error]);
  if (code) check(title + " error", data.error === code, data.error);
  if (!r.ok) check(title + " no data", Object.keys(data).join() === "error");
  check(title + " no contact, account ID or storage URL", !/PrivateFamily|Private Street|09120005555|@example\.com|owner_id|recipient_id|user_id|storage\/v1|svc-key|tok-/.test(JSON.stringify(data)));
  return data;
}
function upload(id, bytes = JPEG, type = "image/jpeg") {
  const form = new FormData();
  form.set("action", "upload");
  form.set("id", id);
  form.set("file", new Blob([bytes], { type }), "user-chosen-name.jpg");
  return form;
}
const list = (actor) => api(actor, { action: "list" });
const sharedItem = (actor, id, status = 200) =>
  api(actor, { action: "shared", id }, status, status === 404 ? "not_found" : undefined);
const own = async (actor, id) => (await list(actor)).mine.find((p) => p.id === id);
const claim = (actor, username, status) => api(actor, { action: "claim", username }, status);
const create = (actor, changes = {}, status) => api(actor, { action: "create", fields: { ...fields, ...changes } }, status);
const share = (actor, id, username, status) => api(actor, { action: "share", id, username }, status);
const image = (actor, id, name, status) => api(actor, { action: "image", id, name }, status);

async function permissions() {
  console.log("# Login, username and pre-migration behavior");
  await mock("reset");
  const owner = await member("owner"), viewer = await member("viewer"), stranger = await member("other", "none"), admin = await member("admin", "admin");
  const actions = ["list", "shared", "username", "claim", "create", "update", "delete", "share", "unshare", "leave", "image", "remove_image", "export"];
  for (const action of actions) await api(null, { action }, 401, "unauthorized");
  await api(null, upload(exampleId), 401);
  await api({ label: "invalid", token: "bad" }, { action: "list" }, 401);
  await api({ label: "admin key", token: ENV.ADMIN_API_KEY }, { action: "list" }, 401);
  await mock("property-missing?on=1");
  await runKeepalive();
  for (const action of actions) {
    await api(owner, { action, fields, username: "orchard", id: exampleId, name: "abcdefghij.jpg" }, 503, "not_configured");
  }
  await mock("property-missing?on=0");
  const first = await list(owner);
  check("blank account has no username, no properties", first.username === null && !first.mine.length && !first.shared.length);
  for (const invalid of ["ab", "x".repeat(25), "a b", "1user", "abc*"]) await claim(viewer, invalid, 400);
  await claim(viewer, "Guest_1");
  check("canonical username", (await api(viewer, { action: "username" })).username === "guest_1");
  await claim(stranger, "GUEST_1", 409);
  await claim(stranger, "other_2");
  check("can choose a username without an ad profile", (await list(stranger)).username === "other_2");
  await api(stranger, { action: "search", username: "guest" }, 400, "bad_action");

  console.log("# Owner, images and data validation");
  for (const invalid of [
    { title: " " }, { title: "x".repeat(101) }, { specification: "x".repeat(501) }, { details: "x".repeat(4001) },
    { lat: 91 }, { lon: -181 }, { lat: "33" }, { lon: null }, { lat: null },
  ]) await create(owner, invalid, 400);
  const { id } = await create(owner, { owner_id: viewer.id, id: exampleId, images: ["abcdefghij.jpg"] });
  const row = (await dump()).private_properties[0];
  check("uses verified owner and server identifiers", row.owner_id === owner.id && id === row.id && id !== exampleId && !row.images.length);
  await api(owner, { action: "search", id, username: "guest" }, 400, "bad_action");
  await api(owner, { action: "export", id: "" }, 404);
  await api(viewer, { action: "delete", id: id + "&owner_id=neq." + viewer.id }, 404);
  await share(owner, id, "guest_1", 400);
  await claim(owner, "Orchard");
  const retried = await claim(owner, "@ORCHARD");
  check("retry the same claim after an interrupted response", retried.username === "orchard" &&
    (await dump()).property_usernames.filter(r => r.user_id === owner.id).length === 1);
  await claim(owner, "replacement", 409);
  check("username cannot be replaced", (await list(owner)).username === "orchard");
  const other = (await create(owner, { title: "Second", lat: null, lon: null })).id;
  await api(owner, upload(id, JPEG, "text/plain"), 400);
  await api(owner, upload(id, Buffer.from("not a jpeg")), 400);
  await api(owner, upload(id, Buffer.concat([JPEG, Buffer.alloc(614401)])), 413);
  const { name } = await api(owner, upload(id));
  const path = id + "/" + name;
  const saved = await dump();
  check("one server-named file, no remaining reservation", /^[a-z0-9]{10,16}\.jpg$/.test(name) && saved.property_images.join() === path && !saved.property_cleanup.length);
  await image(owner, id, name);
  await image(owner, other, name, 404);
  // An unlinked upload in the correct folder must be inaccessible even to someone with a valid share.
  const orphan = id + "/abcdefghij.jpg";
  await mock("put-object?" + new URLSearchParams({ bucket: "property-images", path: orphan, type: "image/jpeg" }));
  const reservation = await fetch(MOCK + "/rest/v1/property_cleanup", {
    method: "POST", headers: { apikey: ENV.SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ path: orphan }),
  });
  check("simulate interrupted upload", reservation.ok && (await dump()).property_images.includes(orphan));
  await image(owner, id, "abcdefghij.jpg", 404);
  await image(owner, exampleId, name, 404);
  const storage = "/storage/v1/object/";
  for (const [lang, dir] of [["fa", "rtl"], ["en", "ltr"]]) {
    const res = await fetch(APP + "/" + lang + "/my-property");
    const html = await res.text();
    check(lang + " shell is localized and noindex", res.ok && html.includes('dir="' + dir + '"') && html.includes("noindex"));
    check(lang + " shell contains no saved data", ![id, owner.id, name, fields.details, ENV.SUPABASE_SERVICE_ROLE_KEY].some((s) => html.includes(s)));
  }
  check("no public read", !(await anon(storage + "public/property-images/" + path)).ok);
  check("no direct member read", !(await anon(storage + "authenticated/property-images/" + path, owner)).ok);
  for (const table of ["private_properties", "property_usernames", "property_shares", "property_cleanup", "property_inbox", "property_access"]) {
    for (const actor of [null, owner]) check("closed relation " + table, (await anon("/rest/v1/" + table + "?select=*", actor)).status === 401);
  }
  for (const view of ["public_listings", "public_map_features", "public_site_photos"]) {
    const r = await anon("/rest/v1/" + view + "?select=*");
    check(view + " has no private data", r.ok && !(await r.json()).length);
  }

  console.log("# Unrelated users, site admins and view-only recipients");
  async function cannotManage(actor) {
    const payload = { id, name, fields, username: "other_2", owner_id: owner.id };
    for (const action of ["update", "delete", "share", "unshare", "remove_image", "export"]) {
      await api(actor, { action, ...payload }, 404, "not_found");
    }
    await api(actor, upload(id), 404);
  }
  for (const actor of [admin, stranger]) {
    const all = await list(actor);
    check(actor.label + " cannot list records", !all.mine.length && !all.shared.length);
    await cannotManage(actor);
    await sharedItem(actor, id, 404);
    await image(actor, id, name, 404);
  }
  await mock("clear-rate");
  for (const invalid of ["guest", "guest_1*", "guest_2", "Orchard"]) await share(owner, id, invalid, 400);
  check("no partial matches or self shares", !(await dump()).property_shares.length);
  await share(owner, id, "GUEST_1");
  await share(owner, id, "guest_1");
  await share(owner, id, "other_2");
  check("duplicate grants are idempotent", (await dump()).property_shares.length === 2);
  const mine = (await list(owner)).mine.find((r) => r.id === id);
  check("owner can see just recipients' usernames", mine.sharedWith.sort().join() === "guest_1,other_2" && !JSON.stringify(mine).includes(viewer.id));
  const inbox = await list(viewer), summary = inbox.shared[0];
  check("only inbox summaries, no notes, exact pins or filenames on list refresh",
    !inbox.mine.length && inbox.shared.length === 1 && summary.id === id && summary.title === fields.title &&
    summary.pinned && summary.photoCount === 1 && summary.owner === "orchard" &&
    Object.keys(summary).sort().join() === "id,owner,photoCount,pinned,title");
  const { property: shared } = await sharedItem(viewer, id);
  check("recipient sees just the selected record", shared.id === id && shared.images.join() === name &&
    shared.details === fields.details && shared.lat === fields.lat && shared.lon === fields.lon);
  check("no other recipients or owner ID disclosed", shared.owner === "orchard" && !shared.sharedWith.length &&
    !JSON.stringify([inbox, shared]).includes(owner.id));
  await sharedItem(viewer, other, 404);
  await sharedItem(viewer, exampleId, 404);
  await cannotManage(viewer);
  await image(viewer, id, name);
  await image(viewer, id, "abcdefghij.jpg", 404);
  await image(viewer, other, name, 404);
  check("only the owner needs the edit revision", mine.revision === 1 && !Object.hasOwn(shared, "revision"));
  await api(owner, { action: "update", id, revision: mine.revision, fields: { details: "Updated note", owner_id: viewer.id, images: [] } });
  const changed = await own(owner, id);
  check("partial edit preserves omitted fields and pin", changed.title === fields.title && changed.specification === fields.specification &&
    changed.lat === fields.lat && changed.lon === fields.lon && changed.revision === mine.revision + 1);
  await api(owner, { action: "update", id, revision: changed.revision, fields: { lat: 34 } }, 400, "bad_fields");
  for (const revision of [undefined, mine.revision]) {
    await api(owner, { action: "update", id, revision, fields }, 409, "conflict");
    await api(owner, { action: "delete", id, revision }, 409, "conflict");
  }
  check("recipient sees edits and retained images", (await sharedItem(viewer, id)).property.details === "Updated note");
  await image(viewer, id, name);

  console.log("# Owner-only exports and immediate revocation");
  const single = (await api(owner, { action: "export", id })).properties;
  check("export one includes photo names, location and details", single.length === 1 && single[0].images[0] === name && single[0].lat === fields.lat && single[0].details === "Updated note");
  check("export all includes both own properties", (await api(owner, { action: "export" })).properties.length === 2);
  check("export all excludes incoming shares", !(await api(viewer, { action: "export" })).properties.length);
  await api(viewer, { action: "leave", id, recipient_id: stranger.id });
  await sharedItem(viewer, id, 404);
  await image(viewer, id, name, 404);
  check("leaving only removes one's own access", !(await list(viewer)).shared.length && (await list(stranger)).shared.length === 1);
  await share(owner, id, "guest_1");
  await api(owner, { action: "unshare", id, username: "Guest_1" });
  await sharedItem(viewer, id, 404);
  await image(viewer, id, name, 404);
  check("owner's revocation removes shared record", !(await list(viewer)).shared.length);
  await image(stranger, id, name);
  await api(owner, { action: "remove_image", id, name });
  await image(stranger, id, name, 404);
  check("photo removal clears only attached file", (await dump()).property_images.join() === orphan);
  await mock("age-property-cleanup");
  await runKeepalive();
  check("keepalive clears interrupted upload", !(await dump()).property_images.length);
  const photo = await api(owner, upload(id));
  await api(owner, { action: "delete", id, revision: (await own(owner, id)).revision });
  await image(stranger, id, photo.name, 404);
  const deleted = await dump();
  check("delete cascades to files and grants", !deleted.property_shares.length && !deleted.property_images.length && deleted.private_properties.length === 1);
}

async function limits() {
  console.log("# Property, photo, username and share attempt limits");
  await mock("reset");
  const owner = await member("owner", "none"), guest = await member("guest");
  await claim(owner, "owner1");
  for (let n = 0; n < 8; n++) await claim(guest, "OWNER1", 409);
  await claim(guest, "guest1", 429);
  await mock("clear-rate");
  await claim(guest, "guest1");

  const { id } = await create(owner);
  for (let n = 1; n < 20; n++) await create(owner);
  await create(owner, {}, 400);
  check("20 properties", (await list(owner)).mine.length === 20);
  for (let n = 0; n < 10; n++) await api(owner, upload(id));
  await api(owner, upload(id), 400, "too_many_images");
  check("10 stored photos", (await dump()).property_images.length === 10);
  await share(owner, id, "guest1");
  for (let n = 1; n < 12; n++) await share(owner, id, "missing" + n, 400);
  await share(owner, id, "another", 429);
  await api(owner, { action: "unshare", id, username: "guest1" });
  check("revocation remains available when sharing is rate-limited", !(await list(guest)).shared.length);
  check("revocation uses a separate budget from edits", (await dump()).rate_events.some((r) => r.kind === "property_revoke" && r.user_id === owner.id));
  for (let n = 0; n < 20; n++) {
    if (n % 10 === 0) await mock("clear-rate");
    const recipient = await member("friend" + n, "none");
    await claim(recipient, recipient.label);
    await share(owner, id, recipient.label);
  }
  await share(owner, id, "guest1", 400);
  check("20 distinct recipients per property", (await dump()).property_shares.length === 20);
  await api(owner, { action: "delete", id, revision: (await own(owner, id)).revision });
  check("bulk photo cleanup", !(await dump()).property_images.length);
  await create(owner);
}

async function concurrentEdits() {
  console.log("# Two tabs edit the same property");
  await mock("reset");
  const user = await member("drafts");
  const { id } = await create(user);
  const { revision } = await own(user, id);
  const changes = [{ title: "East" }, { title: "West" }];
  const results = await Promise.all(changes.map((fields) => fetch(APP + "/api/my/property", {
    method: "POST", headers: { Authorization: "Bearer " + user.token, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "update", id, revision, fields }),
  })));
  const saved = await own(user, id);
  check("exactly one save and one conflict", results.map((r) => r.status).sort().join() === "200,409");
  check("winning draft and original details survive", saved.title === changes[results.findIndex((r) => r.ok)]?.title &&
    saved.details === fields.details && saved.revision === revision + 1);
  await api(user, { action: "update", id, revision: saved.revision, fields: { lat: null, lon: null, details: "" } });
  const cleared = await own(user, id);
  check("explicit removal still works", cleared.lat === null && cleared.lon === null && cleared.details === "");
}

async function runKeepalive() {
  const r = await fetch(APP + "/api/keepalive", { headers: { Authorization: "Bearer " + ENV.CRON_SECRET } });
  check("keepalive succeeded", r.ok && (await r.json()).ok);
}

async function storageOutage() {
  console.log("# Storage downtime, reservations and delete retries");
  await mock("reset");
  const owner = await member("photos");
  const { id } = await create(owner);
  const { name } = await api(owner, upload(id));
  await mock("property-storage-down?on=1");
  await api(owner, { action: "image", id, name }, 502, "photo_unavailable");
  await api(owner, upload(id), 502, "upload_failed");
  check("failed upload is not attached", (await own(owner, id)).images.join() === name);
  await api(owner, { action: "remove_image", id, name });
  await image(owner, id, name, 404);
  let state = await dump();
  check("failed Storage delete leaves durable work", state.property_images.length === 1 && state.property_cleanup.length === 2);
  await mock("property-storage-down?on=0");
  await runKeepalive();
  check("young reservations are not swept", (await dump()).property_cleanup.length === 2);
  await mock("age-property-cleanup");
  await runKeepalive();
  state = await dump();
  check("retry removes the photo and clears both reservations", !state.property_cleanup.length && !state.property_images.length);
}

async function accountDeletion() {
  console.log("# Auth account cascades and deferred Storage cleanup");
  await mock("reset");
  const a = await member("owner"), b = await member("guest"), c = await member("other");
  for (const actor of [a, b, c]) await claim(actor, actor.label);
  const { id } = await create(a);
  const { name } = await api(a, upload(id));
  await share(a, id, b.label);
  await share(a, id, c.label);
  await mock("delete-user?email=" + encodeURIComponent(b.email));
  check("deleting recipient removes only that grant", (await list(a)).mine[0].sharedWith.join() === c.label);
  const replacement = await member("replacement", "none");
  await claim(replacement, b.label);
  check("claiming a freed username does not inherit access", !(await list(replacement)).shared.length);
  await image(c, id, name);
  await mock("delete-user?email=" + encodeURIComponent(a.email));
  await image(c, id, name, 404);
  const after = await dump();
  check("deleting owner removes property, username and remaining grant", !after.private_properties.length && !after.property_shares.length && !after.property_usernames.some((r) => r.user_id === a.id));
  check("file queued independently of property", after.property_cleanup[0]?.path === id + "/" + name);
  await mock("age-property-cleanup");
  await runKeepalive();
  const swept = await dump();
  check("keepalive drains the cleanup queue", !swept.property_cleanup.length && !swept.property_images.length);
}

function schema() {
  console.log("# Migration 025");
  const sql = readFileSync(join(ROOT, "database/migrations/025-my-property.sql"), "utf8")
    .replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();
  const tables = ["property_usernames", "private_properties", "property_shares", "property_cleanup"];
  for (const name of tables) check(name + " RLS enabled", sql.includes("alter table public." + name + " enable row level security"));
  for (const name of [...tables, "property_access", "property_inbox"]) {
    const statements = sql.split(";").filter((s) => s.includes("public." + name));
    check(name + " private", statements.some((s) => s.includes("revoke all on") && s.includes("from public, anon, authenticated")));
    check(name + " service access", statements.some((s) => s.includes("grant select") && s.includes("to service_role")));
  }
  check("both auth user references cascade", sql.match(/references auth\.users\s*\(id\) on delete cascade/g)?.length === 2);
  check("private storage", sql.includes("'property-images', 'property-images', false") && sql.includes("do update set public = false"));
  check("private object policy", sql.includes("as restrictive for all to anon, authenticated") &&
    sql.includes("using (bucket_id <> 'property-images') with check (bucket_id <> 'property-images')"));
  check("rate reservations serialize both budgets", sql.includes("function public.property_attempt(") &&
    sql.includes("pg_advisory_xact_lock(hashtextextended(p_kind || p_ip") && sql.includes("pg_advisory_xact_lock(hashtextextended(p_kind || p_user"));
  check("new account records require a live user when soft deletion is available", sql.includes("deleted_at is null for share") &&
    sql.match(/create trigger property_active_account before insert/g)?.length === 2);
}

try {
  schema();
  await start(ROOT, ["scripts/mock-supabase.mjs"], { MOCK_PORT: "54389" }, MOCK + "/__health");
  await start(clone(), ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "3233"], ENV, APP + "/api/my/property");
  await permissions();
  await concurrentEdits();
  await limits();
  await storageOutage();
  await accountDeletion();
  check("no unhandled server errors", !/⨯|Unhandled|TypeError|ReferenceError/.test(log));
  check("no credentials or private data logged", !/tok-[a-z]|0912\d{7}|@example\.com|PrivateFamily|Private orchard note/.test(log));
} catch (e) {
  console.error("HARNESS ERROR", e.message, log.slice(-1200));
  failed++;
} finally {
  stop();
}
console.log("\n=== " + passed + " passed, " + failed + " failed ===");
process.exitCode = failed ? 1 : 0;
