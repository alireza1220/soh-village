// End-to-end test for the Soh dialect words and sentences (POST /api/dialect and /api/admin/dialect, the table and the public view):
// the real Next.js app (a throwaway copy of the project) against scripts/mock-supabase.mjs.
// Run: node scripts/test-dialect.mjs        (about a minute; it starts its own servers: app on 3226, mock on 54395)
// Never run "next build" for this.
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MOCK_PORT = 54395;
const DEV_PORT = 3226;
const MOCK = `http://localhost:${MOCK_PORT}`;
const APP = `http://localhost:${DEV_PORT}`;
const SVC = "svc-key";
const ANON = "anon-key";
const ENV = {
  NEXT_PUBLIC_SUPABASE_URL: MOCK,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON,
  SUPABASE_SERVICE_ROLE_KEY: SVC,
  IP_HASH_SALT: "t",
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- harness ----------
let passed = 0;
const failures = [];
const check = (name, cond, detail = "") => {
  if (cond) passed++;
  else {
    failures.push({ name, detail: String(detail).slice(0, 600) });
    console.log(`  FAIL ${name} ${detail ? "-- " + String(detail).slice(0, 300) : ""}`);
  }
};
const section = (s) => console.log(`\n# ${s}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const procs = [];
const clones = [];
function start(cmd, args, env, tag, cwd = ROOT) {
  const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let log = "";
  p.stdout.on("data", (d) => (log += d));
  p.stderr.on("data", (d) => (log += d));
  p.tag = tag;
  p.getLog = () => log;
  procs.push(p);
  return p;
}
// "next dev" allows one instance per project dir, so the app runs in a throwaway copy (node_modules is an APFS clone).
function makeClone(tag) {
  const dir = join(tmpdir(), `soh-test-${tag}-${process.pid}`);
  rmSync(dir, { recursive: true, force: true });
  execFileSync("mkdir", ["-p", dir]);
  for (const name of readdirSync(ROOT)) {
    if ([".next", "tsconfig.tsbuildinfo", ".git", ".env.local"].includes(name)) continue;
    execFileSync("cp", [name === "node_modules" ? "-Rc" : "-R", join(ROOT, name), join(dir, name)]);
  }
  clones.push(dir);
  return dir;
}
function killAll() {
  for (const p of procs) {
    try { process.kill(-p.pid, "SIGTERM"); } catch {}
  }
  for (const d of clones) {
    try { rmSync(d, { recursive: true, force: true }); } catch {}
  }
}
process.on("SIGINT", () => { killAll(); process.exit(130); });
process.on("SIGTERM", () => { killAll(); process.exit(143); });

async function waitFor(url, ms, proc) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (proc && proc.exitCode !== null) throw new Error(`${proc.tag} exited early:\n${proc.getLog().slice(-1500)}`);
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await sleep(500);
  }
  throw new Error(`timeout waiting for ${url}${proc ? "\n" + proc.getLog().slice(-1500) : ""}`);
}

// ---------- helpers ----------
let ipSeq = 0;
const freshIp = () => `10.7.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;
async function api(path, body, { ip, token, raw } = {}) {
  const headers = { "Content-Type": "application/json", "x-forwarded-for": ip ?? freshIp() };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(APP + path, { method: "POST", headers, body: raw ?? JSON.stringify(body) });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { _text: text.slice(0, 200) }; }
  return { status: res.status, data };
}
const dump = async () => (await fetch(`${MOCK}/__admin/dump`)).json();
const mock = async (p) => (await fetch(`${MOCK}/__admin/${p}`)).json();
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();
const clearRate = () => mock("clear-rate");
const svcRest = (path, init = {}) => fetch(`${MOCK}/rest/v1/${path}`, { ...init, headers: { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) } });
const anonView = (name, extra = "") => fetch(`${MOCK}/rest/v1/${name}?select=*${extra}`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });

let userSeq = 0;
async function mkUser(label, { role = "user", profile = true, address, verified } = {}) {
  const email = `${label}${++userSeq}@example.com`;
  let id;
  if (profile) id = (await mock("mkprofile?" + qs({ email, first: "First" + label, family: "Family" + label, phone: "0912000" + String(1000 + userSeq), role, address: address ?? `Soh, Street ${userSeq} PrivateAddr${userSeq}`, verified: verified ? 1 : undefined }))).user_id;
  else id = (await mock("mkuser?" + qs({ email }))).id;
  return { email, id, token: `tok-${email}` };
}
const adm = (path, body, u, o = {}) => api(path, body, { token: u?.token, ...o });
// ---------- scenarios ----------
const D = (body, u, o = {}) => api("/api/dialect", body, { token: u?.token, ...o });
const view = async (extra = "") => (await anonView("public_dialect_entries", extra)).json();
const rows = async () => (await dump()).dialect_entries;
const rowOf = async (id) => (await rows()).find((r) => r.id === id);
const word = (over = {}) => ({ action: "create", kind: "word", soh: "نمونه‌واژه", meaningFa: "معنی نمونه", meaningEn: "Sample", note: "", toldBy: "", ...over });
const is = (r, status, error) => r.status === status && r.data.error === error;

async function scenarioMembers() {
  section("members: login, validation, create, public view");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const ann = await mkUser("ann");
  const hidden = await mkUser("hidden");
  await mock("set-profile?" + qs({ email: hidden.email, field: "show_on_ads", value: "false" }));
  const noProfile = await mkUser("noprofile", { profile: false });

  for (const action of ["create", "update", "delete", "mine"]) {
    check(`${action}: no token -> 401`, is(await D({ action }, null), 401, "unauthorized"));
    check(`${action}: garbage token -> 401`, is(await D({ action }, { token: "tok-" }), 401, "unauthorized"));
  }
  check("broken body -> 400 bad_json", is(await api("/api/dialect", null, { token: ann.token, raw: "{nope" }), 400, "bad_json"));
  check("unknown action -> 400 bad_action", is(await D({ action: "nope" }, ann), 400, "bad_action"));
  check("bad kind -> bad_fields", is(await D(word({ kind: "poem" }), ann), 400, "bad_fields"));
  check("no Sohi text -> dialect_soh_required", is(await D(word({ soh: "  \n " }), ann), 400, "dialect_soh_required"));
  check("no meaning at all -> dialect_meaning_required", is(await D(word({ meaningFa: " ", meaningEn: "" }), ann), 400, "dialect_meaning_required"));
  for (const [k, n] of [["soh", 501], ["meaningFa", 1001], ["meaningEn", 1001], ["note", 2001], ["toldBy", 101]])
    check(`${k} too long -> too_long`, is(await D(word({ [k]: "x".repeat(n) }), ann), 400, "too_long"));
  check("nothing was stored by the refused calls", (await rows()).length === 0);

  const a = await D(word({ soh: "  نمونه‌واژه‌ی\n  یک ", note: "line one\n\n\n\nline two", toldBy: "گوینده", confirmed: true, status: "removed", author_id: boss.id }), ann);
  check("create -> ok with an id", a.status === 200 && a.data.ok === true && UUID_RE.test(a.data.id), JSON.stringify(a));
  const row = await rowOf(a.data.id);
  check("stored: author is the login, not confirmed, visible; extra fields ignored", row?.author_id === ann.id && row.confirmed === false && row.status === "ok", JSON.stringify(row));
  check("stored: the line is cleaned (half-space kept), the note keeps one blank line", row?.soh === "نمونه‌واژه‌ی یک" && row.note === "line one\n\nline two", JSON.stringify(row));
  const onlyEn = await D(word({ kind: "sentence", soh: "sample sentence", meaningFa: "" }), hidden);
  const bare = await D(word({ soh: "sample three", meaningEn: "", note: undefined, toldBy: undefined }), noProfile);
  check("one meaning is enough; no profile is needed", onlyEn.status === 200 && bare.status === 200, JSON.stringify([onlyEn, bare]));

  const v = await view();
  const of = (id) => v.find((r) => r.id === id);
  check("everyone reads all three, without login", v.length === 3, JSON.stringify(v));
  check("the view shows the first name only", of(a.data.id)?.author_name === "Firstann" && !JSON.stringify(v).includes("Family"), JSON.stringify(v));
  check("no name when the member hides it, or has no profile", of(onlyEn.data.id)?.author_name === null && of(bare.data.id)?.author_name === null, JSON.stringify(v));
  check("the view has no author id or status", !JSON.stringify(v).includes(ann.id) && v.every((r) => !("author_id" in r) && !("status" in r)), JSON.stringify(v));
  check("the view cannot be asked for author_id", (await fetch(`${MOCK}/rest/v1/public_dialect_entries?select=author_id`, { headers: { apikey: ANON } })).status === 400);
  check("the table is not readable with the public key", (await fetch(`${MOCK}/rest/v1/dialect_entries?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } })).status === 401);
  const noMeaning = await svcRest("dialect_entries", { method: "POST", body: JSON.stringify({ kind: "word", soh: "x" }) });
  check("the database refuses an entry without a meaning (check constraint)", noMeaning.status === 400);
}

async function scenarioOwn() {
  section("members: own entries only; an edit needs a new confirmation");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const ann = await mkUser("ann");
  const bob = await mkUser("bob");
  const id = (await D(word(), ann)).data.id;
  const other = (await D(word({ soh: "bob's sample" }), bob)).data.id;
  await adm("/api/admin/dialect", { action: "set", id, fields: { confirmed: true } }, boss);
  check("confirmed by the admin shows in the view", (await view(`&id=eq.${id}`))[0]?.confirmed === true);

  const mine = await D({ action: "mine" }, ann);
  check("mine lists only my ids", mine.status === 200 && JSON.stringify(mine.data.ids) === JSON.stringify([id]), JSON.stringify(mine));
  check("another member cannot edit it -> 404", is(await D(word({ action: "update", id, soh: "hacked" }), bob), 404, "not_found"));
  check("another member cannot delete it -> 404", is(await D({ action: "delete", id }, bob), 404, "not_found"));
  check("...and nothing changed", (await rowOf(id)).soh === "نمونه‌واژه" && (await rowOf(id)).status === "ok" && (await rowOf(id)).confirmed === true);
  check("a bad id -> 404", is(await D(word({ action: "update", id: "1 or 1=1" }), ann), 404, "not_found") && is(await D({ action: "delete", id: "x&author_id=neq.0" }, ann), 404, "not_found"));
  check("an edit is validated the same way", is(await D(word({ action: "update", id, meaningFa: "", meaningEn: "" }), ann), 400, "dialect_meaning_required"));

  const before = (await rowOf(id)).updated_at;
  await sleep(20);
  const up = await D(word({ action: "update", id, kind: "sentence", soh: "changed sample", meaningFa: "", meaningEn: "new", note: "n", toldBy: "t", confirmed: true }), ann);
  const row = await rowOf(id);
  check("my edit works and replaces all six fields", up.status === 200 && row.kind === "sentence" && row.soh === "changed sample" && row.meaning_fa === "" && row.meaning_en === "new" && row.note === "n" && row.told_by === "t", JSON.stringify([up, row]));
  check("an edit sets confirmed back to false", row.confirmed === false, JSON.stringify(row));
  check("updated_at moved, author unchanged", row.updated_at > before && row.author_id === ann.id, JSON.stringify(row));

  check("delete my own -> ok", (await D({ action: "delete", id }, ann)).data.ok === true);
  check("it is hidden, not erased", (await rowOf(id))?.status === "removed");
  const v = await view();
  check("the public view hides it", v.length === 1 && v[0].id === other, JSON.stringify(v));
  check("mine no longer lists it", (await D({ action: "mine" }, ann)).data.ids.length === 0);
  check("a removed entry cannot be edited -> 404", is(await D(word({ action: "update", id }), ann), 404, "not_found") && (await rowOf(id)).status === "removed");
}

async function scenarioAdmin() {
  section("admin: list, search, confirm, hide, restore, delete");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const ann = await mkUser("ann");
  const A = (body, u = boss) => adm("/api/admin/dialect", body, u);
  const first = (await D(word({ soh: "alpha sample", toldBy: "Old Teller" }), ann)).data.id;
  await sleep(20);
  const second = (await D(word({ soh: "beta, (sample) 100%", meaningEn: "Other" }), ann)).data.id;

  const bodies = [{ action: "list" }, { action: "set", id: first, fields: { confirmed: true } }, { action: "delete", id: first }];
  for (const body of bodies) {
    check(`admin ${body.action}: no token -> 401`, is(await A(body, null), 401, "unauthorized"));
    const r = await A(body, ann);
    check(`admin ${body.action}: normal member -> 403 and no data`, r.status === 403 && JSON.stringify(r.data) === JSON.stringify({ error: "forbidden" }), JSON.stringify(r));
  }
  check("the refused calls changed nothing", (await rows()).length === 2 && (await rowOf(first)).confirmed === false);

  const l = await A({ action: "list" });
  check("list: newest first, total 2", l.status === 200 && l.data.total === 2 && l.data.entries.map((e) => e.id).join() === [second, first].join(), JSON.stringify(l));
  const e = l.data.entries[1];
  check("list: admin shape with full name and author id", e.authorName === "Firstann Familyann" && e.authorId === ann.id && e.status === "ok" && e.toldBy === "Old Teller" && e.meaningFa === "معنی نمونه" && e.confirmed === false, JSON.stringify(e));
  const q = async (text) => (await A({ action: "list", q: text })).data.entries.map((x) => x.id).join();
  check("search in the Sohi text, the meaning and who said it", (await q("ALPHA")) === first && (await q("other")) === second && (await q("teller")) === first);
  check("search with commas, parentheses and % is plain text", (await q("beta, (sample) 100%")) === second && (await q("%zzz")) === "");
  check("list: bad status -> bad_status", is(await A({ action: "list", status: "pending" }), 400, "bad_status"));

  const c = await A({ action: "set", id: first, fields: { confirmed: true } });
  check("confirm", c.status === 200 && c.data.entry.confirmed === true && c.data.entry.authorName === "Firstann Familyann", JSON.stringify(c));
  const h = await A({ action: "set", id: first, fields: { status: "removed" } });
  check("hide keeps the confirmation", h.data.entry?.status === "removed" && h.data.entry.confirmed === true, JSON.stringify(h));
  check("a hidden entry leaves the public view", (await view()).length === 1);
  check("list status=removed / ok", (await A({ action: "list", status: "removed" })).data.total === 1 && (await A({ action: "list", status: "ok" })).data.total === 1 && (await A({ action: "list", status: "all" })).data.total === 2);
  await A({ action: "set", id: first, fields: { status: "ok" } });
  check("restore brings it back", (await view()).length === 2);
  // Confirming with the version that was read: an edit in between wins.
  const listed = async () => (await A({ action: "list" })).data.entries.find((x) => x.id === first);
  await A({ action: "set", id: first, fields: { confirmed: false } });
  const seen = (await listed()).updatedAt;
  await sleep(20);
  await D(word({ action: "update", id: first, soh: "alpha sample edited", toldBy: "Old Teller" }), ann);
  const stale = await A({ action: "set", id: first, fields: { confirmed: true }, seenUpdatedAt: seen });
  check("confirm of an older version -> 409 with the new text", stale.status === 409 && stale.data.error === "entry_changed" && stale.data.entry?.soh === "alpha sample edited", JSON.stringify(stale));
  check("...and it stays not confirmed", (await rowOf(first)).confirmed === false);
  const fresh = await A({ action: "set", id: first, fields: { confirmed: true }, seenUpdatedAt: stale.data.entry?.updatedAt });
  check("confirm of the current version works", fresh.status === 200 && fresh.data.entry.confirmed === true, JSON.stringify(fresh));
  check("confirm with a bad version -> bad_fields", is(await A({ action: "set", id: first, fields: { confirmed: true }, seenUpdatedAt: "x" }), 400, "bad_fields"));

  check("un-confirm", (await A({ action: "set", id: first, fields: { confirmed: false } })).data.entry?.confirmed === false);

  check("set: nothing to change -> bad_fields", is(await A({ action: "set", id: first, fields: {} }), 400, "bad_fields") && is(await A({ action: "set", id: first }), 400, "bad_fields"));
  check("set: other fields are ignored", is(await A({ action: "set", id: first, fields: { soh: "x", author_id: null } }), 400, "bad_fields"));
  check("set: wrong values are refused", is(await A({ action: "set", id: first, fields: { confirmed: "yes" } }), 400, "bad_fields") && is(await A({ action: "set", id: first, fields: { status: "x" } }), 400, "bad_status"));
  check("unknown id -> 404", is(await A({ action: "set", id: "11111111-1111-4111-8111-111111111111", fields: { confirmed: true } }), 404, "not_found") && is(await A({ action: "delete", id: "nope" }), 404, "not_found"));
  check("unknown action -> bad_action", is(await A({ action: "nope" }), 400, "bad_action"));
  check("delete for good", (await A({ action: "delete", id: first })).data.ok === true && !(await rowOf(first)) && (await rows()).length === 1);
  check("deleting again -> 404", is(await A({ action: "delete", id: first }), 404, "not_found"));

  await svcRest("dialect_entries", { method: "POST", body: JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ kind: "word", soh: `page ${i}`, meaning_en: "m" }))) });
  const p1 = await A({ action: "list" }), p2 = await A({ action: "list", offset: 50 });
  check("pages of 50", p1.data.entries?.length === 50 && p2.data.entries?.length === 11 && p1.data.total === 61, `${p1.data.entries?.length} ${p2.data.entries?.length} ${p1.data.total}`);
}

async function scenarioLimits() {
  section("limits: per day and per hour");
  await mock("reset");
  const ann = await mkUser("ann");
  const bob = await mkUser("bob");
  const fill = (n, over) => svcRest("dialect_entries", { method: "POST", body: JSON.stringify(Array.from({ length: n }, (_, i) => ({ author_id: ann.id, kind: "word", soh: `w${i}`, meaning_en: "m", ...over }))) });
  await fill(150, { created_at: new Date(Date.now() - 25 * 3600_000).toISOString() });
  await fill(99);
  check("entries older than a day do not count: number 100 is accepted", (await D(word(), ann)).status === 200);
  check("number 101 of the day -> too_many_entries", is(await D(word(), ann), 400, "too_many_entries"));
  await svcRest(`dialect_entries?author_id=eq.${ann.id}`, { method: "PATCH", body: JSON.stringify({ status: "removed" }) });
  check("deleting does not free the day limit", is(await D(word(), ann), 400, "too_many_entries"));
  check("another member can still add", (await D(word(), bob)).status === 200);

  await clearRate();
  const write = { action: "delete", id: "nope" }; // passes the gates, then 404: a cheap call on the write budget
  let ok = 0;
  for (let i = 0; i < 120; i++) if ((await D(write, bob)).status === 404) ok++;
  check("120 changes an hour per member pass", ok === 120, ok);
  check("call 121 -> 429 rate_limited (from another IP too)", is(await D(write, bob), 429, "rate_limited"));
  check('"mine" has its own budget and still works', (await D({ action: "mine" }, bob)).status === 200);
  await clearRate();
  let looks = 0;
  for (let i = 0; i < 300; i++) if ((await D({ action: "mine" }, bob)).status === 200) looks++;
  check('300 "mine" lookups an hour per member pass', looks === 300, looks);
  check('lookup 301 -> 429', is(await D({ action: "mine" }, bob), 429, "rate_limited"));
  check("...and adding still works", (await D(word(), bob)).status === 200);
  await clearRate();
  const ip = "10.99.99.99";
  let passedIp = 0;
  for (let i = 0; i < 200; i++) if ((await D(write, { token: "tok-" }, { ip })).status === 401) passedIp++;
  check("200 changes an hour per IP pass the IP gate", passedIp === 200, passedIp);
  check("call 201 from that IP -> 429", is(await D(write, ann, { ip }), 429, "rate_limited"));
}

async function main() {
  const m = start("node", ["scripts/mock-supabase.mjs"], { MOCK_PORT: String(MOCK_PORT) }, "mock");
  await waitFor(`${MOCK}/__health`, 10000, m);
  console.log("mock up");
  const dev = start("npx", ["next", "dev", "-p", String(DEV_PORT)], ENV, "next-dev", makeClone("dialect"));
  try {
    await waitFor(`${APP}/api/dialect`, 180000, dev); // GET answers 405: the app is up, no page needed
    console.log("next dev up");
    await scenarioMembers();
    await scenarioOwn();
    await scenarioAdmin();
    await scenarioLimits();
    const log = dev.getLog();
    check("dev server log: no unhandled server errors", !/⨯|Unhandled|TypeError|ReferenceError/.test(log), log.split("\n").filter((l) => /⨯|Unhandled|TypeError|ReferenceError/.test(l)).slice(0, 4).join(" | "));
    check("dev server log: no token, phone or email printed", !/tok-[a-z]/.test(log) && !/0912\d{7}/.test(log) && !/@example\.com/.test(log));
  } finally {
    try { process.kill(-dev.pid, "SIGTERM"); } catch {}
  }
  const seeded = start("node", ["scripts/mock-supabase.mjs"], { MOCK_PORT: String(MOCK_PORT + 1), MOCK_SEED: "1" }, "seeded mock");
  await waitFor(`http://localhost:${MOCK_PORT + 1}/__health`, 20000, seeded);
  const sample = await (await fetch(`http://localhost:${MOCK_PORT + 1}/rest/v1/public_dialect_entries?select=*`, { headers: { apikey: ANON } })).json();
  check("MOCK_SEED=1 gives a few sample words and sentences", sample.length === 4 && sample.some((x) => x.kind === "word") && sample.some((x) => x.kind === "sentence"), JSON.stringify(sample));
}

let code = 0;
try {
  await main();
} catch (e) {
  console.log("\nHARNESS ERROR", e.message);
  failures.push({ name: "harness", detail: e.message });
  code = 2;
} finally {
  killAll();
}
console.log(`\n=== ${passed} passed, ${failures.length} failed ===`);
for (const f of failures) console.log(`- ${f.name}: ${f.detail}`);
process.exit(code || (failures.length ? 1 : 0));
