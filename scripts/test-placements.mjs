// Tests for "show this picture in other places" (migration 021): the one rule, the admin API, set scope, inheritance, the run-before-the-migration
// fallback, and that there is always ONE row and ONE file per picture. The real Next.js app (a throwaway copy) against scripts/mock-supabase.mjs.
// Run: node scripts/test-placements.mjs        (about a minute; it starts its own servers: app on 3231, mock on 54391)
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MOCK_PORT = 54391;
const DEV_PORT = 3231;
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

let userSeq = 0;
async function mkUser(label, { role = "user", profile = true, address, verified } = {}) {
  const email = `${label}${++userSeq}@example.com`;
  let id;
  if (profile) id = (await mock("mkprofile?" + qs({ email, first: "First" + label, family: "Family" + label, phone: "0912000" + String(1000 + userSeq), role, address: address ?? `Soh, Street ${userSeq} PrivateAddr${userSeq}`, verified: verified ? 1 : undefined }))).user_id;
  else id = (await mock("mkuser?" + qs({ email }))).id;
  return { email, id, token: `tok-${email}` };
}
const adm = (path, body, u, o = {}) => api(path, body, { token: u?.token, ...o });
const is = (r, status, error) => r.status === status && r.data.error === error;
// ---------- the pure rule ----------
const hook = `export async function resolve(spec, ctx, next) {
  if (spec.startsWith("@/")) return next(${JSON.stringify(pathToFileURL(join(ROOT, "src") + "/").href)} + spec.slice(2) + ".ts", ctx);
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));
const L = await import("../src/lib/site-photos.ts");

function unit() {
  section("the rule (src/lib/site-photos.ts)");
  const p = (over = {}) => ({ section: "words", alsoIn: [], hiddenIn: [], ...over });
  check("own section and gallery by default, nothing else", L.showsIn(p(), "words") && L.showsIn(p(), "gallery") && !L.showsIn(p(), "home") && !L.showsIn(p(), "food"));
  check("ticked places show it", L.showsIn(p({ alsoIn: ["home", "food"] }), "home") && L.showsIn(p({ alsoIn: ["food"] }), "food"));
  check("hidden wins, also over its own section and the gallery", !L.showsIn(p({ hiddenIn: ["words"] }), "words") && !L.showsIn(p({ hiddenIn: ["gallery"] }), "gallery") && !L.showsIn(p({ alsoIn: ["food"], hiddenIn: ["food"] }), "food"));
  check("hidden from one place, still in the others", L.showsIn(p({ alsoIn: ["food"], hiddenIn: ["words"] }), "food") && L.showsIn(p({ alsoIn: ["food"], hiddenIn: ["words"] }), "gallery"));
  const angles = [{ id: "a", groupId: null }, { id: "b", groupId: "a" }, { id: "c", groupId: null }];
  check("the whole event is found from any of its photos, shown on the page or not", L.eventPhotos(angles, angles[1]).map((x) => x.id).join() === "a,b" && L.eventPhotos(angles, angles[2]).length === 1);
  const offered = ["home", "gallery", "words", "food"];
  const t = L.placementsFromTicks(p({ alsoIn: ["village", "food"] }), offered, new Set(["home"]));
  check("checklist -> alsoIn / hiddenIn (places not offered are kept)", t.alsoIn.join() === "village,home" && t.hiddenIn.join() === "gallery,words", JSON.stringify(t));
  const back = L.placementsFromTicks(p({ ...t }), offered, new Set(["words", "gallery"]));
  check("...and ticking again brings it back", back.alsoIn.join() === "village" && back.hiddenIn.length === 0, JSON.stringify(back));
  const places = new Set(["home", "gallery", "words"]);
  const ok = L.parseSitePhotoInput({ alsoIn: ["home", "home"], hiddenIn: [] }, "update", places);
  check("parse dedupes", ok.ok && ok.value.also_in.join() === "home" && ok.value.hidden_in.length === 0, JSON.stringify(ok));
  for (const bad of [{ alsoIn: "home" }, { alsoIn: ["nope"] }, { hiddenIn: [1] }, { hiddenIn: null }])
    check(`parse refuses ${JSON.stringify(bad)}`, L.parseSitePhotoInput(bad, "update", places).ok === false);
  check("a row without the columns reads as not placed anywhere extra", L.sitePhotoFromRow({ id: "x", section: "words" }).alsoIn.length === 0);
  const sql = readFileSync(join(ROOT, "database/migrations/021-photo-placements.sql"), "utf8");
  check("migration 021 is re-runnable and appends the columns to the view", /add column if not exists also_in text\[\] not null default '\{\}'/.test(sql) && /add column if not exists hidden_in/.test(sql) && /group_id, place_key, also_in, hidden_in\s+from public\.site_photos/.test(sql) && /if not exists \(select 1 from pg_constraint/.test(sql));
}

// ---------- API ----------
const S = (body, u, o) => adm("/api/admin/site-photos", body, u, o);
const rows = async () => (await dump()).site_photos;
const files = async () => (await dump()).site_photos_files;
const read = (cols) => fetch(`${MOCK}/rest/v1/public_site_photos?select=${cols}&order=created_at.asc`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });

async function upload(boss, sec, extra = {}) {
  const sg = await S({ action: "sign", section: sec, ext: "webp" }, boss);
  const fd = new FormData(); // a browser-style signed upload
  fd.append("cacheControl", "3600");
  fd.append("", new Blob([new Uint8Array(3000)], { type: "image/webp" }), "f");
  await fetch(sg.data.upload.url, { method: "PUT", body: fd });
  const fields = { file: sg.data.name, width: 800, height: 600, captionEn: "A walnut", credit: "Test" };
  return S({ action: "create", section: sec, fields, ...extra }, boss);
}

async function peopleCards() {
  section("People: edits keep the original photo and layout keys");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const { sectionBySlug } = await import("../src/lib/site.ts");
  const { codeCards } = await import("../src/lib/site-layout.ts");
  const { personId, personKey } = await import("../src/lib/people-cards.ts");
  const cards = codeCards("people", sectionBySlug("people").blocks);
  const { key, unit } = cards[0];
  const id = personId(key);
  const alias = `p:${id}`;
  const place = (body, user) => adm("/api/admin/site-places", body, user);
  const layout = (body) => adm("/api/admin/layout", body, boss);
  const save = { action: "save-person", key, fields: { titleEn: "First name", textFa: "زندگی‌نامه", source: "Family" } };
  check("signed out", (await place(save)).status === 401);
  check("regular member", (await place(save, await mkUser("member"))).status === 403);
  for (const bad of ["people/unknown", "history/age", alias, undefined])
    check(`rejects key ${bad}`, is(await place({ ...save, key: bad }, boss), 400, "bad_fields"));
  check("a title is required", is(await place({ ...save, fields: { titleFa: "", titleEn: "" } }, boss), 400, "title_required"));
  check("length limit", is(await place({ ...save, fields: { titleEn: "x".repeat(121) } }, boss), 400, "too_long"));
  check("no rejected write persisted", (await dump()).site_places.length === 0);

  const photo = await upload(boss, "people", { placeKey: key });
  check("photo attached before editing", photo.status === 200 && photo.data.photo.placeKey === key);
  check("share original card", (await layout({ action: "show", key, changes: { history: true } })).status === 200);
  const list = `cards|${unit.key}`;
  check("order original cards", (await layout({ action: "order", lists: { [list]: cards.map((c) => c.key).reverse() } })).status === 200);
  const firstEdit = textEn => place({ ...save, fields: { textEn }, expected: { textEn: cards[0].card.text.en } }, boss);
  const race = await Promise.all([firstEdit("One editor"), firstEdit("Another editor")]);
  check("only one simultaneous first edit is accepted", race.filter(r => r.status === 200).length === 1 && race.some(r => is(r, 409, "edit_conflict")));
  const winner = race.find(r => r.status === 200)?.data.place;
  check("first edit preserves the other language and source", winner?.textFa === cards[0].card.text.fa && winner?.source === cards[0].card.source);
  for (const card of cards) {
    const r = await place({ ...save, key: card.key }, boss);
    const p = r.data.place;
    check(`original key round trip: ${card.key}`, r.status === 200 && p.section === "people" && p.id === personId(card.key) && personKey(p.id) === card.key && p.textFa === save.fields.textFa);
  }
  const seed = cards[0].card;
  const stale = { ...save, fields: { textFa: "Second biography" }, expected: { textFa: seed.text.fa } };
  check("same-field conflict preserves first edit", is(await place(stale, boss), 409, "edit_conflict"));
  const again = await place({ ...save, fields: { titleFa: "نام تازه", textEn: "New biography" },
    expected: { titleFa: (seed.label ?? seed.title).fa, textEn: winner.textEn } }, boss);
  const revised = again.data.place;
  check("other fields merge with the first edit", again.status === 200 && revised.id === id && revised.titleEn === save.fields.titleEn && revised.textFa === save.fields.textFa && revised.source === "Family");
  await place({ action: "update", id, fields: { status: "family" } }, boss);
  const cleared = await place({ ...save, fields: { titleEn: "", source: "" }, expected: { titleEn: save.fields.titleEn, source: "Family" } }, boss);
  check("explicitly clearing fields preserves status", cleared.status === 200 && cleared.data.place.titleEn === "" && cleared.data.place.source === null && cleared.data.place.status === "family");
  check("original cannot be deleted", is(await place({ action: "delete", id }, boss), 400, "bad_fields"));
  check("alias cannot receive photos", is(await upload(boss, "people", { placeKey: alias }), 400, "bad_fields"));
  check("alias cannot be hidden", is(await layout({ action: "show", key: alias, changes: { people: false } }), 400, "bad_fields"));
  for (const lists of [{ [list]: [alias] }, { [`photos|${alias}`]: [] }])
    check("alias cannot be ordered", is(await layout({ action: "order", lists }), 400, "bad_fields"));
  const db = await dump();
  check("one row per original card", db.site_places.length === cards.length && db.site_places.find((p) => p.id === id)?.text_en === "New biography");
  check("same photo, sharing and order", db.site_photos.length === 1 && db.site_photos[0].place_key === key && db.site_placements[0].item_key === key && db.site_orders[0].keys.at(-1) === key);
  const { SITE_PLACE_LIMITS } = await import("../src/lib/site-places.ts");
  const fixtures = Array.from({ length: SITE_PLACE_LIMITS.perSection - 1 }, (_, i) => ({ section: "people", title_en: `Person ${i}` }));
  await fetch(`${MOCK}/rest/v1/site_places`, { method: "POST", headers: { apikey: SVC, "Content-Type": "application/json" }, body: JSON.stringify(fixtures) });
  const create = { action: "create", section: "people", fields: { titleEn: "New person" } };
  const added = await place(create, boss);
  check("original edits leave all slots for new people", added.status === 200 && is(await place(create, boss), 400, "too_many_places"));
  check("can still edit an original at the limit", (await place(save, boss)).status === 200);
  const extra = added.data.place.id;
  const change = { action: "update", id: extra, fields: { textEn: "First draft" }, expected: { textEn: "" } };
  check("added people also detect stale updates", (await place(change, boss)).status === 200 && is(await place({ ...change, fields: { textEn: "Later" } }, boss), 409, "edit_conflict"));
  check("additional people can still have photos and be deleted", !personKey(extra) && (await upload(boss, "people", { placeKey: `p:${extra}` })).status === 200 && (await place({ action: "delete", id: extra }, boss)).status === 200);
}

async function scenarios() {
  section("admin API: places");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const plain = await mkUser("plain");
  const a = await upload(boss, "words");
  check("a new photo has no extra places", a.status === 200 && a.data.photo.alsoIn.length === 0 && a.data.photo.hiddenIn.length === 0, JSON.stringify(a));
  const id = a.data.photo.id;
  const up = (fields, o = {}, u = boss) => S({ action: "update", id, ...o, fields }, u);
  check("non-admin -> 403", (await up({ alsoIn: ["home"] }, {}, plain)).status === 403);
  check("no login -> 401", (await S({ action: "update", id, fields: { alsoIn: ["home"] } })).status === 401);
  for (const bad of [{ alsoIn: ["forum"] }, { alsoIn: "home" }, { hiddenIn: ["../x"] }, { hiddenIn: [null] }])
    check(`${JSON.stringify(bad)} -> bad_fields`, is(await up(bad), 400, "bad_fields"));
  const before = JSON.stringify(await files());
  const r = await up({ alsoIn: ["home", "food", "food", "words", "gallery"], hiddenIn: ["words", "words"] });
  check("saved, deduped, own section and gallery not stored in alsoIn", r.status === 200 && r.data.photo.alsoIn.join() === "home,food" && r.data.photo.hiddenIn.join() === "words", JSON.stringify(r));
  check("still one row and one file", (await rows()).length === 1 && JSON.stringify(await files()) === before && (await files()).length === 1);
  const pub = await (await read(L.SITE_PHOTO_COLUMNS)).json();
  const seen = L.sitePhotoFromRow(pub[0]);
  check("the public view carries the places", L.showsIn(seen, "home") && L.showsIn(seen, "food") && L.showsIn(seen, "gallery") && !L.showsIn(seen, "words"), JSON.stringify(pub));
  const cap = await up({ captionEn: "New caption" });
  check("a caption change leaves the places alone", cap.data.photo.alsoIn.join() === "home,food" && cap.data.photo.hiddenIn.join() === "words", JSON.stringify(cap));
  const off = await up({ alsoIn: [], hiddenIn: ["words", "gallery"] });
  check("hidden everywhere keeps the row and the file", off.status === 200 && (await rows()).length === 1 && (await files()).length === 1);
  const on = await up({ hiddenIn: [] });
  check("...and it can be brought back", on.data.photo.hiddenIn.length === 0);

  section("sets: scope and inheritance");
  await up({ alsoIn: ["home"], hiddenIn: ["gallery"] });
  const b = await upload(boss, "words", { groupId: id });
  check("a new angle inherits the places", b.status === 200 && b.data.photo.alsoIn.join() === "home" && b.data.photo.hiddenIn.join() === "gallery", JSON.stringify(b));
  await up({ alsoIn: ["food"], hiddenIn: [] });
  const byId = async () => Object.fromEntries((await rows()).map((x) => [x.id, x]));
  let all = await byId();
  check("without scope only that photo changes", all[id].also_in.join() === "food" && all[b.data.photo.id].also_in.join() === "home", JSON.stringify(all));
  const set = await up({ alsoIn: ["tourism"], hiddenIn: ["words"] }, { scope: "set" });
  all = await byId();
  check("scope set changes every photo of the event", set.status === 200 && Object.values(all).every((x) => x.also_in.join() === "tourism" && x.hidden_in.join() === "words"), JSON.stringify(all));
  check("two pictures: two rows and two files", (await rows()).length === 2 && (await files()).length === 2);
  const del = await S({ action: "delete", id }, boss);
  check("delete removes the one row and file, so it is gone from every place", del.status === 200 && (await rows()).length === 1 && (await files()).length === 1);

  section("new code before migration 021");
  await mock("reset");
  const boss2 = await mkUser("boss", { role: "admin" });
  await mock("placements-missing?on=1");
  const c = await upload(boss2, "words");
  check("upload works", c.status === 200 && c.data.photo.alsoIn.length === 0, JSON.stringify(c));
  const d = await upload(boss2, "words", { groupId: c.data.photo.id });
  check("adding an angle works", d.status === 200, JSON.stringify(d));
  check("the new column list is refused with 400 (the page then falls back)", (await read(L.SITE_PHOTO_COLUMNS)).status === 400);
  const old = await read(L.SITE_PHOTO_COLUMNS_BEFORE_PLACEMENTS);
  check("...and the old one still shows the photos", old.status === 200 && (await old.json()).length === 2);
  const no = await S({ action: "update", id: c.data.photo.id, fields: { alsoIn: ["home"] } }, boss2);
  check("saving places -> 503 placements_not_ready", is(no, 503, "placements_not_ready"), JSON.stringify(no));
  check("captions still save", (await S({ action: "update", id: c.data.photo.id, fields: { captionEn: "ok" } }, boss2)).status === 200);
  await mock("placements-missing?on=0");
}

async function main() {
  unit();
  const m = start("node", ["scripts/mock-supabase.mjs"], { MOCK_PORT: String(MOCK_PORT) }, "mock");
  await waitFor(`${MOCK}/__health`, 10000, m);
  const dev = start("npx", ["next", "dev", "-p", String(DEV_PORT)], ENV, "next-dev", makeClone("placements"));
  try {
    await waitFor(`${APP}/api/admin/site-photos`, 180000, dev);
    await peopleCards();
    await scenarios();
    const log = dev.getLog();
    check("dev server log: no unhandled server errors", !/⨯|Unhandled|TypeError|ReferenceError/.test(log), log.split("\n").filter((l) => /⨯|Unhandled|TypeError|ReferenceError/.test(l)).slice(0, 4).join(" | "));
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
