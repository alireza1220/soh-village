// End-to-end test for the village map (POST /api/my/places and /api/admin/map, the two tables and the public view of migration 019):
// the real Next.js app (a throwaway copy of the project) against scripts/mock-supabase.mjs.
// Run: node scripts/test-map.mjs        (about a minute; it starts its own servers: app on 3228, mock on 54393)
// Never run "next build" for this.
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MOCK_PORT = 54393;
const DEV_PORT = 3228;
const MOCK = `http://localhost:${MOCK_PORT}`;
const APP = `http://localhost:${DEV_PORT}`;
const SVC = "svc-key";
const ANON = "anon-key";
const API_KEY = "test-admin-api-key-0123456789";
const ENV = {
  ADMIN_API_KEY: API_KEY,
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
const M = (body, u, o = {}) => api("/api/my/places", body, { token: u?.token, ...o });
const is = (r, status, error) => r.status === status && r.data.error === error;
const mine = async () => (await dump()).user_places;
const features = async () => (await dump()).map_features;
const featureOf = async (id) => (await features()).find((r) => r.id === id);
const view = async () => (await anonView("public_map_features")).json();
const spot = (over = {}) => ({ action: "add", name: "باغ نمونه", note: "", lat: 33.44, lon: 51.45, ...over });
const place = (over = {}) => ({ nameFa: "جای نمونه", nameEn: "Sample spot", cat: "farm", status: "check", noteFa: "", noteEn: "", lat: 33.45, lon: 51.46, ...over });
const road = (over = {}) => ({ nameFa: "راه نمونه", nameEn: "Sample road", noteFa: "", noteEn: "", path: [[33.44, 51.45], [33.45, 51.46]], ...over });
const anonTable = (name, key = ANON, bearer = key) => fetch(`${MOCK}/rest/v1/${name}?select=*`, { headers: { apikey: key, Authorization: `Bearer ${bearer}` } });

async function scenarioMine() {
  section("members: login, validation, own places only");
  await mock("reset");
  const ann = await mkUser("ann", { profile: false });
  const bob = await mkUser("bob");
  const boss = await mkUser("boss", { role: "admin" });
  for (const action of ["list", "add", "update", "delete"]) {
    check(`${action}: no token -> 401`, is(await M({ action }, null), 401, "unauthorized"));
    check(`${action}: garbage token -> 401`, is(await M({ action }, { token: "tok-" }), 401, "unauthorized"));
  }
  check("the admin API key is not a member login", is(await M({ action: "list" }, { token: API_KEY }), 401, "unauthorized"));
  check("broken body -> bad_json", is(await api("/api/my/places", null, { token: ann.token, raw: "{nope" }), 400, "bad_json"));
  check("unknown action -> bad_action", is(await M({ action: "nope" }, ann), 400, "bad_action"));
  const refused = [
    ["no name", { name: "  " }], ["name not a string", { name: 5 }], ["name too long", { name: "x".repeat(81) }], ["note too long", { note: "x".repeat(501) }], ["note not a string", { note: 1 }],
    ["no lat", { lat: undefined }], ["lat as text", { lat: "33" }], ["lat out of range", { lat: 90.1 }], ["lon out of range", { lon: -180.1 }], ["lon null", { lon: null }],
  ];
  for (const [name, over] of refused) check(`add: ${name} -> bad_fields`, is(await M(spot(over), ann), 400, "bad_fields"));
  check("nothing was stored by the refused calls", (await mine()).length === 0);

  const a = await M(spot({ name: "  باغ \n من ", note: "one\n\n\n\ntwo", user_id: bob.id, id: "11111111-1111-4111-8111-111111111111" }), ann);
  check("add works without a profile and answers the place", a.status === 200 && a.data.ok === true && UUID_RE.test(a.data.place?.id) && a.data.place.name === "باغ من" && a.data.place.note === "one\n\ntwo" && a.data.place.lat === 33.44 && a.data.place.lon === 51.45, JSON.stringify(a));
  const id = a.data.place.id;
  check("the owner is the login, whatever the body says", (await mine())[0].user_id === ann.id && id !== "11111111-1111-4111-8111-111111111111");
  check("the answer has no user id", !JSON.stringify(a.data).includes(ann.id));
  await sleep(20);
  const second = (await M(spot({ name: "second", note: undefined }), ann)).data.place.id;
  const bobs = (await M(spot({ name: "bob's" }), bob)).data.place.id;
  const l = await M({ action: "list" }, ann);
  check("list: only mine, newest first", l.status === 200 && l.data.places.map((p) => p.id).join() === [second, id].join(), JSON.stringify(l));
  check("...the other member sees only theirs", (await M({ action: "list" }, bob)).data.places.map((p) => p.id).join() === bobs);
  check("...an admin sees none of them", (await M({ action: "list" }, boss)).data.places.length === 0);
  check("another member cannot update it -> 404", is(await M({ action: "update", id, name: "hacked" }, bob), 404, "not_found"));
  check("another member cannot delete it -> 404", is(await M({ action: "delete", id }, bob), 404, "not_found"));
  check("an admin cannot delete it either -> 404", is(await M({ action: "delete", id }, boss), 404, "not_found"));
  check("...and nothing changed", (await mine()).length === 3 && (await mine()).find((r) => r.id === id).name === "باغ من");
  check("a bad id -> 404", is(await M({ action: "update", id: "x", name: "n" }, ann), 404, "not_found") && is(await M({ action: "delete", id: `${id}&user_id=neq.0` }, ann), 404, "not_found"));

  const up = await M({ action: "update", id, name: "renamed" }, ann);
  check("update the name only: the rest stays", up.status === 200 && up.data.place.name === "renamed" && up.data.place.note === "one\n\ntwo" && up.data.place.lat === 33.44, JSON.stringify(up));
  const moved = await M({ action: "update", id, name: "renamed", note: "", lat: 33.5, lon: 51.5 }, ann);
  check("update moves it and clears the note", moved.data.place?.lat === 33.5 && moved.data.place.lon === 51.5 && moved.data.place.note === "", JSON.stringify(moved));
  for (const over of [{ name: "" }, { name: "n", lat: 100 }, { name: "n", lon: "1" }, { name: "n", note: null }, { name: "n", note: "x".repeat(501) }])
    check(`update: ${JSON.stringify(over).slice(0, 40)} -> bad_fields`, is(await M({ action: "update", id, ...over }, ann), 400, "bad_fields"));
  check("delete my own", (await M({ action: "delete", id }, ann)).data.ok === true && !(await mine()).some((r) => r.id === id));
  check("deleting again -> 404", is(await M({ action: "delete", id }, ann), 404, "not_found"));

  check("the table is closed to the public key", (await anonTable("user_places")).status === 401);
  check("...and to a member's own token", (await anonTable("user_places", ANON, ann.token)).status === 401);
  check("there is no public view of it", (await anonTable("public_user_places")).status === 404);
  const badRow = await svcRest("user_places", { method: "POST", body: JSON.stringify({ user_id: ann.id, name: "", lat: 1, lon: 1 }) });
  check("the database refuses an empty name (check constraint)", badRow.status === 400);
}

async function scenarioLimits() {
  section("limits: 100 places, and per hour");
  await mock("reset");
  const ann = await mkUser("ann");
  const bob = await mkUser("bob");
  await svcRest("user_places", { method: "POST", body: JSON.stringify(Array.from({ length: 99 }, (_, i) => ({ user_id: ann.id, name: `p${i}`, lat: 1, lon: 1 }))) });
  check("number 100 is accepted", (await M(spot(), ann)).status === 200);
  check("number 101 -> too_many", is(await M(spot(), ann), 400, "too_many"));
  const l = (await M({ action: "list" }, ann)).data.places;
  check("list returns all 100", l.length === 100, l.length);
  check("another member can still add", (await M(spot(), bob)).status === 200);
  await M({ action: "delete", id: l[0].id }, ann);
  check("deleting frees a slot", (await M(spot(), ann)).status === 200);

  await clearRate();
  const write = { action: "delete", id: "nope" }; // passes the gates, then 404
  let ok = 0;
  for (let i = 0; i < 120; i++) if ((await M(write, bob)).status === 404) ok++;
  check("120 changes an hour per member pass", ok === 120, ok);
  check("call 121 -> rate_limited", is(await M(write, bob), 429, "rate_limited"));
  check('"list" has its own budget', (await M({ action: "list" }, bob)).status === 200);
}

async function scenarioAdmin() {
  section("admin: add, move, hide, restore, roads, public view");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const ann = await mkUser("ann");
  const A = (body, u = boss) => adm("/api/admin/map", body, u);
  const save = (fields, id, u) => A({ action: "save_place", id, fields }, u);
  const saveRoad = (fields, id) => A({ action: "save_road", id, fields });

  for (const body of [{ action: "list" }, { action: "save_place", fields: place() }, { action: "save_road", fields: road() }, { action: "delete", id: "soh-3" }, { action: "restore", id: "soh-3" }]) {
    check(`admin ${body.action}: no token -> 401`, is(await A(body, null), 401, "unauthorized"));
    const r = await A(body, ann);
    check(`admin ${body.action}: normal member -> 403 and no data`, r.status === 403 && JSON.stringify(r.data) === JSON.stringify({ error: "forbidden" }), JSON.stringify(r));
  }
  check("the refused calls stored nothing", (await features()).length === 0);
  check("unknown action -> bad_action", is(await A({ action: "nope" }), 400, "bad_action"));
  check("empty list", JSON.stringify((await A({ action: "list" })).data) === JSON.stringify({ ok: true, features: [] }));

  const refused = [
    ["no names", { nameFa: " ", nameEn: "" }], ["name too long", { nameEn: "x".repeat(81) }], ["name not a string", { nameFa: 1 }], ["note too long", { noteFa: "x".repeat(501) }], ["note missing", { noteEn: undefined }],
    ["bad cat", { cat: "toString" }], ["bad status", { status: "ok" }], ["lat out of range", { lat: 91 }], ["lon as text", { lon: "51" }], ["no lat", { lat: undefined }],
  ];
  for (const [name, over] of refused) check(`save_place: ${name} -> bad_fields`, is(await save(place(over)), 400, "bad_fields"));
  check("save_place: no fields -> bad_fields", is(await A({ action: "save_place" }), 400, "bad_fields"));
  for (const [name, path] of [["one point", [[1, 1]]], ["501 points", Array(501).fill([1, 1])], ["a triple", [[1, 1], [1, 1, 1]]], ["lat out of range", [[91, 1], [1, 1]]], ["not an array", "x"], ["text coordinates", [["1", 1], [1, 1]]]])
    check(`save_road: ${name} -> bad_fields`, is(await saveRoad(road({ path })), 400, "bad_fields"));
  check("save_road: no names -> bad_fields", is(await saveRoad(road({ nameFa: "", nameEn: "" })), 400, "bad_fields"));
  check("nothing stored by the refused calls", (await features()).length === 0);

  // add
  const added = await save(place({ nameEn: "", noteFa: "یادداشت", hidden: true, author_id: ann.id }));
  const f = added.data.feature;
  check("add a place -> a new uuid and the feature shape", added.status === 200 && UUID_RE.test(f?.id) && f.kind === "place" && f.nameFa === "جای نمونه" && f.cat === "farm" && f.status === "check" && f.noteFa === "یادداشت" && f.lat === 33.45 && f.path === null && f.hidden === false, JSON.stringify(added));
  check("the author is the admin", (await featureOf(f.id)).author_id === boss.id);
  // move
  const moved = await save(place({ lat: 33.5, lon: 51.5 }), f.id);
  check("move an added place", moved.data.feature?.id === f.id && moved.data.feature.lat === 33.5 && (await features()).length === 1, JSON.stringify(moved));
  check("unknown or bad id -> 404", is(await save(place(), "11111111-1111-4111-8111-111111111111"), 404, "not_found") && is(await save(place(), "x&id=neq.0"), 404, "not_found") && is(await save(place(), "soh-9999"), 404, "not_found") && is(await save(place(), 7), 404, "not_found"));

  // a shipped place
  const s1 = await save(place({ nameEn: "Soh moved", cat: "village", status: "confirmed", lat: 33.44, lon: 51.452 }), "soh-3");
  check("move a shipped place: a row with its id", s1.data.feature?.id === "soh-3" && s1.data.feature.lat === 33.44 && (await features()).length === 2, JSON.stringify(s1));
  const s2 = await save(place({ nameEn: "Soh again", lat: 33.441 }), "soh-3");
  check("...saving again replaces it", s2.data.feature?.nameEn === "Soh again" && (await features()).length === 2, JSON.stringify(s2));
  check("delete a shipped place hides it", (await A({ action: "delete", id: "soh-3" })).data.ok === true && (await featureOf("soh-3")).hidden === true && (await featureOf("soh-3")).name_en === "Soh again");
  const gone = (await view()).find((r) => r.id === "soh-3");
  check("the public view shows it as hidden", gone?.hidden === true);
  check("...with none of its names, notes or position", gone && [gone.name_fa, gone.name_en, gone.note_fa, gone.note_en].every((x) => x === "") && gone.lat === null && gone.lon === null && gone.path === null, JSON.stringify(gone));
  check("hide a shipped place that was never changed", (await A({ action: "delete", id: "soh-4" })).data.ok === true && (await featureOf("soh-4")).hidden === true);
  const listed = (await A({ action: "list" })).data.features;
  check("list includes hidden ones", listed.length === 3 && listed.filter((x) => x.hidden).length === 2, JSON.stringify(listed));
  check("saving a hidden shipped place shows it again", (await save(place(), "soh-4")).data.feature?.hidden === false);
  check("restore drops the row", (await A({ action: "restore", id: "soh-3" })).data.ok === true && !(await featureOf("soh-3")));
  check("restoring an unchanged place is fine", (await A({ action: "restore", id: "soh-3" })).data.ok === true);
  check("restore is for shipped ids only", is(await A({ action: "restore", id: f.id }), 404, "not_found") && is(await A({ action: "restore", id: "soh-9999" }), 404, "not_found") && !!(await featureOf(f.id)));
  check("delete an unknown shipped id -> 404", is(await A({ action: "delete", id: "soh-9999" }), 404, "not_found") && !(await featureOf("soh-9999")));

  // roads
  const r = await saveRoad(road());
  const rid = r.data.feature?.id;
  check("add a road", r.status === 200 && UUID_RE.test(rid) && r.data.feature.kind === "road" && r.data.feature.lat === null && r.data.feature.path.length === 2, JSON.stringify(r));
  const r2 = await saveRoad(road({ path: [[1, 2], [3, 4], [5, 6]] }), rid);
  check("change a road", r2.data.feature?.path?.length === 3 && r2.data.feature.path[2][1] === 6, JSON.stringify(r2));
  check("500 points are accepted", (await saveRoad(road({ path: Array(500).fill([1, 1]) }), rid)).status === 200);
  check("a road cannot take a place id, nor a place a road id", is(await saveRoad(road(), "soh-3"), 404, "not_found") && is(await saveRoad(road(), f.id), 404, "not_found") && is(await save(place(), rid), 404, "not_found"));

  // public view
  const v = await view();
  check("the public view is readable without login", v.length === 3 && v.some((x) => x.id === rid && x.path.length === 500) && v.some((x) => x.id === f.id), JSON.stringify(v).slice(0, 300));
  check("...without the author or dates", v.every((x) => !("author_id" in x) && !("created_at" in x)) && !JSON.stringify(v).includes(boss.id));
  check("the table is closed to the public key", (await anonTable("map_features")).status === 401);
  check("...and to a member's token", (await anonTable("map_features", ANON, ann.token)).status === 401);
  const shapeless = await svcRest("map_features", { method: "POST", body: JSON.stringify({ id: "soh-5", kind: "place", name_en: "x" }) });
  check("the database refuses a visible place without a position", shapeless.status === 400);

  // delete for good
  check("delete an added road and place", (await A({ action: "delete", id: rid })).data.ok === true && (await A({ action: "delete", id: f.id })).data.ok === true && !(await featureOf(rid)) && !(await featureOf(f.id)));
  check("deleting again -> 404", is(await A({ action: "delete", id: f.id }), 404, "not_found"));

  // the admin API key
  const byKey = await save(place(), undefined, { token: API_KEY });
  check("the admin API key can add (no author)", byKey.status === 200 && (await featureOf(byKey.data.feature.id)).author_id === null, JSON.stringify(byKey));

  await svcRest("map_features", { method: "POST", body: JSON.stringify(Array.from({ length: 1999 }, () => ({ id: crypto.randomUUID(), kind: "place", name_en: "n", lat: 1, lon: 1 }))) });
  check("at 2000 rows a new one -> too_many", is(await save(place()), 400, "too_many"));
  check("...an existing one can still be moved", (await save(place({ lat: 2 }), byKey.data.feature.id)).status === 200);
  check("...and a shipped one hidden", (await A({ action: "delete", id: "soh-5" })).status === 200);
  const all = (await A({ action: "list" })).data.features;
  check("list returns every row past 1000", all.length === (await features()).length && all.length > 2000, all.length);
}

async function scenarioNotRun() {
  section("before migration 019: clear answers");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  await mock("map-missing?on=1");
  for (const body of [{ action: "list" }, spot(), { action: "update", id: "11111111-1111-4111-8111-111111111111", name: "n" }, { action: "delete", id: "11111111-1111-4111-8111-111111111111" }])
    check(`member ${body.action} -> 503 not_configured`, is(await M(body, boss), 503, "not_configured"));
  for (const body of [{ action: "list" }, { action: "save_place", fields: place() }, { action: "save_place", id: "soh-3", fields: place() }, { action: "save_road", fields: road() }, { action: "delete", id: "soh-3" }, { action: "restore", id: "soh-3" }])
    check(`admin ${body.action} -> 503 not_configured`, is(await adm("/api/admin/map", body, boss), 503, "not_configured"));
  check("the public read fails, so the page shows the shipped places", (await anonView("public_map_features")).status === 404);
  await mock("map-missing?on=0");
}

async function main() {
  const m = start("node", ["scripts/mock-supabase.mjs"], { MOCK_PORT: String(MOCK_PORT) }, "mock");
  await waitFor(`${MOCK}/__health`, 10000, m);
  console.log("mock up");
  const dev = start("npx", ["next", "dev", "-p", String(DEV_PORT)], ENV, "next-dev", makeClone("map"));
  try {
    await waitFor(`${APP}/api/my/places`, 180000, dev); // GET answers 405: the app is up, no page needed
    console.log("next dev up");
    await scenarioMine();
    await scenarioLimits();
    await scenarioAdmin();
    await scenarioNotRun();
    const log = dev.getLog();
    check("dev server log: no unhandled server errors", !/⨯|Unhandled|TypeError|ReferenceError/.test(log), log.split("\n").filter((l) => /⨯|Unhandled|TypeError|ReferenceError/.test(l)).slice(0, 4).join(" | "));
    check("dev server log: no token, phone or email printed", !/tok-[a-z]/.test(log) && !/0912\d{7}/.test(log) && !/@example\.com/.test(log) && !log.includes(API_KEY));
  } finally {
    try { process.kill(-dev.pid, "SIGTERM"); } catch {}
  }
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
