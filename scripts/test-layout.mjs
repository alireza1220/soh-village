// Tests for hide / share / move on the pages (migration 021, src/lib/site-layout.ts): the pure rules, the SQL, the admin API, what visitors get in the
// HTML (production build, so the cache and its expiry on save are the real ones) and the run-before-the-migration fallback.
// Run: node scripts/test-layout.mjs        (a few minutes; it starts its own servers: app on 3232, mock on 54390)
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MOCK_PORT = 54390;
const DEV_PORT = 3232;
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
  IP_HASH_SALT: "test-salt-test-salt-test-salt-test-salt-0123456789",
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
// ---------- the pure rules ----------
const hook = `export async function resolve(spec, ctx, next) {
  if (spec.startsWith("@/")) return next(${JSON.stringify(pathToFileURL(join(ROOT, "src") + "/").href)} + spec.slice(2) + ".ts", ctx);
  if (spec.startsWith("./") && !/\\.[a-z]+$/.test(spec)) { try { return await next(spec + ".ts", ctx); } catch {} }
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));
const L = await import("../src/lib/site-layout.ts");
const { sections } = await import("../src/lib/site.ts");
const X = await import("../src/lib/search-index.ts");
const PH = await import("../src/lib/site-photos.ts");
const history = sections.find((s) => s.slug === "history");
const AGE = "history/age", NAME = "history/the-name", ROAD = "history/the-caravan-road";

function unit() {
  section("the rules (src/lib/site-layout.ts)");
  const lay = (placements = {}, orders = {}) => ({ placements, orders });
  check("a card is on its own page only", L.isVisible(lay(), AGE, "history", "history") && !L.isVisible(lay(), AGE, "history", "home"));
  const shared = L.applyShow(undefined, "history", { home: true, tourism: true });
  check("ticking shows it elsewhere too", shared.alsoIn.join() === "home,tourism" && shared.hiddenIn.length === 0, JSON.stringify(shared));
  const off = L.applyShow(shared, "history", { history: false, home: false });
  check("hidden from its own page and one other, still in the third", off.hiddenIn.join() === "history,home" && L.visiblePages(lay({ [AGE]: off }), AGE, "history").join() === "tourism", JSON.stringify(off));
  check("...and an admin still has it on those pages", L.isOnPage(lay({ [AGE]: off }), AGE, "history", "home"));
  check("shown again", L.applyShow(off, "history", { history: true, home: true }).hiddenIn.length === 0);
  check("unticking a page it was never on adds nothing", L.applyShow(undefined, "history", { food: false }).hiddenIn.length === 0);
  check("applyOrder: saved first, new items after, unknown keys ignored", L.applyOrder(["a", "b", "c", "d"], (x) => x, ["c", "gone", "a"]).join("") === "cabd");
  check("applyOrder without a list keeps the order", L.applyOrder(["a", "b"], (x) => x, undefined).join("") === "ab");

  const units = L.sectionUnits("history", history.blocks);
  check("every unit key is unique and well formed", new Set(units.map((u) => u.key)).size === units.length && units.every((u) => L.BLOCK_KEY_RE.test(u.key)), units.map((u) => u.key).join());
  for (const s of sections) {
    const keys = L.sectionUnits(s.slug, s.blocks).map((u) => u.key);
    check(`${s.slug}: unit keys unique and valid`, new Set(keys).size === keys.length && keys.every((k) => L.BLOCK_KEY_RE.test(k)), keys.join());
    const before = L.sectionUnits(s.slug, [{ t: "p", text: { fa: "نو", en: "A brand new paragraph added later" } }, ...s.blocks]).map((u) => u.key);
    check(`${s.slug}: adding a block leaves the other keys alone`, before.slice(1).join() === keys.join(), before.join());
  }

  const cards = [{ key: "a", native: "g1" }, { key: "b", native: "g1" }, { key: "c", native: "g2" }, { key: "p:1", native: null }];
  const boxes = ["g1", "g2", "s/_places"];
  let lists = L.arrangeCards(lay(), boxes, "s/_places", cards);
  const at = (b) => lists.get(b).map((c) => c.key).join();
  check("code cards in their block, admin places in More places", at("g1") === "a,b" && at("g2") === "c" && at("s/_places") === "p:1");
  check("a code card does not leave its block", L.moveCard(lists, boxes, "g1", "b", 1) === null && L.moveCard(lists, boxes, "g1", "a", -1) === null);
  check("swap inside a block", L.moveCard(lists, boxes, "g1", "b", -1)["cards|g1"].join() === "b,a");
  const up = L.moveCard(lists, boxes, "s/_places", "p:1", -1);
  check("an admin place moves into the block above", up["cards|g2"].join() === "c,p:1" && up["cards|s/_places"].length === 0, JSON.stringify(up));
  lists = L.arrangeCards(lay({}, up), boxes, "s/_places", cards);
  const higher = L.moveCard(lists, boxes, "g2", "p:1", -1);
  check("...and above a code card: one ordering", higher["cards|g2"].join() === "p:1,c", JSON.stringify(higher));
  lists = L.arrangeCards(lay({}, { "cards|g1": ["b", "a"] }), boxes, "s/_places", [...cards, { key: "new", native: "g1" }]);
  check("a card added later appears after the saved order", at("g1") === "b,a,new");

  check("a photo of a hidden card stays away", !L.cardPhotoAllowed(lay({ [AGE]: { alsoIn: [], hiddenIn: ["history"] } }), AGE, "history", "gallery") && L.cardPhotoAllowed(lay(), AGE, "history", "gallery"));
  check("...also when its block is hidden", !L.cardPhotoAllowed(lay({ "history/_cards-age": { alsoIn: [], hiddenIn: ["history"] } }), AGE, "history", "gallery", "history/_cards-age"));

  const holderKey = L.cardBlocks(sections)[AGE];
  const blockHidden = lay({ [holderKey]: { alsoIn: [], hiddenIn: ["history"] } });
  check("a ticked photo of a card in a hidden block stays off other pages", !L.cardPhotoAllowed(blockHidden, AGE, "history", "home", holderKey) && !L.cardPhotoAllowed(blockHidden, AGE, "history", "tourism", holderKey));
  const ph = (alsoIn = [], hiddenIn = []) => ({ section: "history", alsoIn, hiddenIn });
  check("card photo: follows its own section on other pages", PH.showsOnCard(ph(), "food") && !PH.showsOnCard(ph([], ["history"]), "food"));
  check("...hidden from just one other page", !PH.showsOnCard(ph([], ["food"]), "food") && PH.showsOnCard(ph([], ["food"]), "history"));
  check("...ticked for a page although hidden from its own", PH.showsOnCard(ph(["food"], ["history"]), "food"));
  const unticked = PH.placementsFromTicks(ph(), ["history", "food", "home"], new Set(["history"]), ["history", "food"]);
  check("unticking a page that shows the card hides the photo there", unticked.hiddenIn.join() === "food" && unticked.alsoIn.length === 0, JSON.stringify(unticked));
  const kept = PH.placementsFromTicks(ph(), ["history", "food"], new Set(["history", "food"]), ["history", "food"]);
  check("...and ticked it stays without a new entry", kept.alsoIn.length === 0 && kept.hiddenIn.length === 0, JSON.stringify(kept));

  section("search follows the layout");
  const found = (layout) => X.search(X.buildIndex(undefined, undefined, layout), "The caravan road", "en").sections.filter((h) => h.entry.title.en === "The caravan road").map((h) => h.entry.path);
  check("found on its page", found(lay()).join() === "history", JSON.stringify(found(lay())));
  check("hidden: not found", found(lay({ [ROAD]: { alsoIn: [], hiddenIn: ["history"] } })).length === 0);
  check("hidden on its page but shown on another: leads there", found(lay({ [ROAD]: { alsoIn: ["tourism"], hiddenIn: ["history"] } })).join() === `tourism#${L.anchorOf(ROAD)}`);
  const holder = L.codeCards("history", history.blocks).find((c) => c.key === ROAD).unit.key;
  check("its block hidden: not found", found(lay({ [holder]: { alsoIn: [], hiddenIn: ["history"] } })).length === 0);

  section("photo categories: the rules");
  const cats = (slug) => L.categoriesOf(slug, sections.find((s) => s.slug === slug).blocks);
  check("tourism: the headed groups", cats("tourism").map((c) => c.name.en).join("|") === "Landmarks|Religious sites|Nature and walks", JSON.stringify(cats("tourism")));
  check("headed link groups are categories too", cats("resources").length === 3, JSON.stringify(cats("resources")));
  check("a page without headed groups has none", cats("history").length === 0);
  check("every category list key is accepted and recognised", sections.every((s) => cats(s.slug).every((c) => L.LIST_KEY_RE.test(L.categoryList(c.key)) && L.isCategoryList(L.categoryList(c.key)))));
  check("band and card photo orders are not category lists", !L.isCategoryList("photos|tourism/_photos") && !L.isCategoryList("photos|tourism/imamzadeh-yusuf") && !L.isCategoryList("photos|p:x") && !L.isCategoryList("cards|tourism/_cards-landmarks"));
  check("withMember adds once and removes only that key", L.withMember(["a", "b"], "c", true).join("") === "abc" && L.withMember(["a", "b"], "a", true).join("") === "ab" && L.withMember(["a", "b", "c"], "b", false).join("") === "ac");
  check("exchanged swaps two keys, or says they are gone", L.exchanged(["a", "x", "b"], "a", "b").join("") === "bxa" && L.exchanged(["a"], "a", "b") === null);

  check("reordering what is on screen keeps the other saved places", L.reordered(["a", "x", "b"], ["b", "a"]).join("") === "bxa" && L.reordered(["a", "x"], ["c", "a"]).join("") === "cxa" && L.reordered(undefined, ["b", "a"]).join("") === "ba");
  const inCats = lay({}, { "photos|tourism/_cards-landmarks": ["s1"], "photos|resources/_links-reference-sources": ["s2"], "photos|tourism/_photos": ["s3"] });
  check("categorised sets: of one page's categories, or of any", [...L.categorisedSets(inCats, ["tourism/_cards-landmarks"])].join() === "s1" && [...L.categorisedSets(inCats)].sort().join() === "s1,s2" && L.categorisedSets(inCats, []).size === 0);

  section("migration 021 SQL");
  const sql = readFileSync(join(ROOT, "database/migrations/021-photo-placements.sql"), "utf8");
  for (const t of ["site_placements", "site_orders"]) {
    check(`${t}: re-runnable, server only, service role`, sql.includes(`create table if not exists public.${t}`) && sql.includes(`alter table public.${t} enable row level security`) && sql.includes(`revoke all on public.${t} from anon, authenticated`) && sql.includes(`grant all on public.${t} to service_role`));
    check(`${t}: public view with explicit columns`, new RegExp(`create or replace view public\\.public_${t} as select [a-z_, ]+ from public\\.${t};`).test(sql) && sql.includes(`grant select on public.public_${t} to anon, authenticated`));
  }
  check("no SELECT * in the new views and no policies", !/view public\.public_site_(placements|orders) as select \*/.test(sql) && !/create policy/i.test(sql));
}

// ---------- API and pages ----------
const A = (body, u, o) => adm("/api/admin/layout", body, u, o);
const P = (body, u) => adm("/api/admin/site-places", body, u);
/** The page as a visitor's HTML, without the scripts (the serialised data is not what is shown). */
// The first request after a save makes Next rebuild the prerendered page (it may still be answered with the old one, which the
// browser corrects from a fresh read of the layout); the check is on what is served from then on.
const html = async (path) => {
  await (await fetch(APP + path)).text();
  await sleep(700);
  return (await (await fetch(APP + path)).text()).replace(/<script\b[\s\S]*?<\/script>/g, "");
};
const has = (h, key) => h.includes(`id="${L.anchorOf(key)}"`);
const order = (h, ...keys) => keys.map((k) => h.indexOf(`id="${L.anchorOf(k)}"`)).every((x, i, all) => x >= 0 && (i === 0 || x > all[i - 1]));

async function scenarios() {
  section("admin API: gate and validation");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const plain = await mkUser("plain");
  const hide = { action: "show", key: AGE, changes: { history: false } };
  check("no login -> 401", (await A(hide)).status === 401);
  check("not an admin -> 403", (await A(hide, plain)).status === 403);
  for (const bad of [{ key: "../x" }, { key: AGE, changes: { nope: true } }, { key: AGE, changes: { history: "no" } }, { key: AGE, changes: {} }, { key: AGE, changes: [] }])
    check(`show ${JSON.stringify(bad)} -> bad_fields`, is(await A({ action: "show", changes: { history: false }, ...bad }, boss), 400, "bad_fields"));
  check("unknown card -> 404", is(await A({ action: "show", key: "history/no-such-card", changes: { history: false } }, boss), 404, "not_found"));
  check("unknown block -> 404", is(await A({ action: "show", key: "history/_p-nothing", changes: { history: false } }, boss), 404, "not_found"));
  check("a block is hidden only from its own page", is(await A({ action: "show", key: "history/_related", changes: { home: true } }, boss), 400, "bad_fields"));
  for (const lists of [{}, { "nope|x": [] }, { "main|history": ["a", "a"] }, { "main|history": [1] }, { "main|history": "a" }, { "main|history": ["<x>"] }])
    check(`order ${JSON.stringify(lists)} -> bad_fields`, is(await A({ action: "order", lists }, boss), 400, "bad_fields"));
  check("bad action", is(await A({ action: "drop" }, boss), 400, "bad_action"));

  section("hide");
  let h = await html("/en/history");
  check("as written before any change", has(h, AGE) && has(h, NAME) && order(h, AGE, NAME, ROAD) && h.includes(`href="#${L.anchorOf(AGE)}"`), h.slice(0, 200));
  check("every card has a Share button and no admin tools for visitors", h.includes('aria-label="Share: Age"') && !h.includes("Move up") && !h.includes("Show this card in"));
  const r = await A(hide, boss);
  check("hide saved", r.status === 200 && r.data.placement.hiddenIn.join() === "history", JSON.stringify(r));
  // Test the editor's immediate refresh before an HTML visit warms the page cache.
  for (const lang of ["en", "fa"]) {
    const refresh = await fetch(APP + "/" + lang + "/history", { headers: { RSC: "1" } });
    const type = refresh.headers.get("content-type");
    const payload = await refresh.text();
    check(`${lang} refresh after saving returns page data`,
      refresh.status === 200 && type?.startsWith("text/x-component") && payload.length > 0,
      `${refresh.status} ${type} (${payload.length} characters)`);
  }
  h = await html("/en/history");
  check("the rebuilt page has neither the card nor its contents entry (no redeploy, no waiting)", !has(h, AGE) && !h.includes(`#${L.anchorOf(AGE)}"`) && has(h, NAME));
  check("same in Persian", !has(await html("/fa/history"), AGE));
  const row = (await dump()).site_placements;
  check("one override row", row.length === 1 && row[0].item_key === AGE, JSON.stringify(row));
  await A({ ...hide, changes: { history: true } }, boss);
  check("show again brings it back and leaves no row", has(await html("/en/history"), AGE) && (await dump()).site_placements.length === 0);

  section("share a card to other pages");
  await A({ action: "show", key: AGE, changes: { home: true, food: true } }, boss);
  check("on the home page", has(await html("/en"), AGE));
  h = await html("/en/food");
  check("on another section page, once", h.split(`id="${L.anchorOf(AGE)}"`).length === 2);
  await A({ action: "show", key: AGE, changes: { history: false } }, boss);
  check("hidden from its own page, still in the others", !has(await html("/en/history"), AGE) && has(await html("/en/food"), AGE) && has(await html("/en"), AGE));
  await A({ action: "show", key: AGE, changes: { home: false } }, boss);
  check("hidden from one of the others", !has(await html("/en"), AGE) && has(await html("/en/food"), AGE));

  section("move");
  await mock("reset");
  const boss2 = await mkUser("boss", { role: "admin" });
  await A({ action: "show", key: AGE, changes: { history: false } }, boss2);
  await A({ action: "show", key: AGE, changes: { history: true } }, boss2);
  const units = L.sectionUnits("history", history.blocks);
  const cardsUnit = units.find((u) => u.block.t === "cards");
  const keys = L.codeCards("history", history.blocks).map((c) => c.key);
  const swapped = await A({ action: "order", lists: { [`cards|${cardsUnit.key}`]: [NAME, AGE, ...keys.slice(2)] } }, boss2);
  check("order saved", swapped.status === 200, JSON.stringify(swapped));
  h = await html("/en/history");
  check("cards in the new order", order(h, NAME, AGE, ROAD), "");
  check("the contents list follows", h.indexOf(`href="#${L.anchorOf(NAME)}"`) < h.indexOf(`href="#${L.anchorOf(AGE)}"`));
  await A({ action: "order", lists: { [`cards|${cardsUnit.key}`]: [ROAD] } }, boss2);
  h = await html("/en/history");
  check("saving replaces the list; unlisted cards follow in their order", order(h, ROAD, AGE, NAME) && (await dump()).site_orders.length === 1);
  const notice = units.find((u) => u.block.t === "notice");
  await A({ action: "order", lists: { "main|history": [notice.key, cardsUnit.key] } }, boss2);
  h = await html("/en/history");
  check("a block moved to the top", h.indexOf("pg-notice__title") < h.indexOf(`id="${L.anchorOf(AGE)}"`));
  await A({ action: "show", key: notice.key, changes: { history: false } }, boss2);
  check("a block hidden", !(await html("/en/history")).includes("pg-notice__title"));
  await A({ action: "show", key: "home/_guide", changes: { home: false } }, boss2);
  check("a home page section hidden", !(await html("/en")).includes('id="hm-guide-title"'));

  section("admin places: same ordering, shared, deleted everywhere");
  const made = await P({ action: "create", section: "history", fields: { titleEn: "Old mill", titleFa: "آسیاب کهنه", textEn: "A mill" } }, boss2);
  check("place created", made.status === 200, JSON.stringify(made));
  const key = `p:${made.data.place.id}`;
  h = await html("/en/history");
  check("in the first HTML, after the code cards", has(h, key) && order(h, AGE, key));
  await A({ action: "order", lists: { [`cards|${cardsUnit.key}`]: [key, ...keys], "cards|history/_places": [] } }, boss2);
  check("moved above the code cards", order(await html("/en/history"), key, AGE, NAME));
  await A({ action: "show", key, changes: { tourism: true } }, boss2);
  check("shared to another page", has(await html("/en/tourism"), key));
  await P({ action: "update", id: made.data.place.id, fields: { titleEn: "Old water mill" } }, boss2);
  check("an edit shows everywhere", (await html("/en/tourism")).includes("Old water mill") && (await html("/en/history")).includes("Old water mill"));
  await A({ action: "show", key, changes: { history: false } }, boss2);
  check("hidden from its own page only", !has(await html("/en/history"), key) && has(await html("/en/tourism"), key));
  const del = await P({ action: "delete", id: made.data.place.id }, boss2);
  check("deleted from every page, with its row", del.status === 200 && !has(await html("/en/tourism"), key) && !(await dump()).site_placements.some((x) => x.item_key === key));

  section("photo order lists");
  const po = await A({ action: "order", lists: { "photos|history/_photos": ["f:opening.jpg"], [`photos|${AGE}`]: ["00000000-0000-4000-8000-000000000000"], "band|history": ["content", "photos"] } }, boss2);
  check("band, page photo and card photo orders are stored", po.status === 200, JSON.stringify(po));
  // Uploaded photos are read by the browser, so their order is checked through what the browser reads.
  const seen = await (await fetch(`${MOCK}/rest/v1/public_site_orders?select=${L.ORDER_COLUMNS}`, { headers: { apikey: ANON } })).json();
  const got = L.layoutFromRows([], seen).orders;
  check("the public view carries them", got["band|history"].join() === "content,photos" && got["photos|history/_photos"].join() === "f:opening.jpg" && got[`photos|${AGE}`].length === 1, JSON.stringify(seen));

  section("photo categories: admin API");
  await mock("reset");
  const boss5 = await mkUser("boss", { role: "admin" });
  const plain5 = await mkUser("plain");
  const LAND = "tourism/_cards-landmarks", HOLY = "tourism/_cards-religious-sites", REF = "resources/_links-reference-sources";
  let n = 0;
  const addPhoto = async (extra = {}) => {
    const r = await fetch(`${MOCK}/rest/v1/site_photos`, { method: "POST", headers: { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ section: "tourism", file: `categ000000${++n}.webp`, width: 800, height: 600, credit: "Test", license: "Test", ...extra }) });
    return (await r.json())[0].id;
  };
  const stored = async (cat) => ((await dump()).site_orders.find((o) => o.list_key === L.categoryList(cat))?.keys ?? []);
  const cat = (set, changes, u = boss5) => A({ action: "category", set, changes }, u);
  const one = await addPhoto();
  const angle = await addPhoto({ group_id: one });
  check("not an admin -> 403", (await cat(one, { [LAND]: true }, plain5)).status === 403);
  for (const [label, body] of [["no such category", { set: one, changes: { "history/_cards": true } }], ["the photo band", { set: one, changes: { "tourism/_photos": true } }], ["not a boolean", { set: one, changes: { [LAND]: "yes" } }], ["no changes", { set: one, changes: {} }], ["not a set id", { set: "x", changes: { [LAND]: true } }]])
    check(`category: ${label} -> bad_fields`, is(await A({ action: "category", ...body }, boss5), 400, "bad_fields"));
  check("a photo that does not exist -> 404", is(await cat("00000000-0000-4000-8000-000000000000", { [LAND]: true }), 404, "not_found"));
  check("an angle is not a set of its own -> 404", is(await cat(angle, { [LAND]: true }), 404, "not_found"));
  const two = await cat(one, { [LAND]: true, [REF]: true });
  check("one set in two categories, one of another section", two.status === 200 && (await stored(LAND)).join() === one && (await stored(REF)).join() === one, JSON.stringify(two));
  await cat(one, { [LAND]: true });
  check("ticking again adds nothing", (await stored(LAND)).length === 1);
  check("nothing is copied", (await dump()).site_photos.length === 2);
  check("the whole-list save cannot overwrite a category", is(await A({ action: "order", lists: { [L.categoryList(LAND)]: [] } }, boss5), 400, "bad_fields") && (await stored(LAND)).join() === one);

  const more = [];
  for (let i = 0; i < 5; i++) more.push(await addPhoto());
  const all = await Promise.all(more.map((id) => cat(id, { [LAND]: true, [HOLY]: true })));
  check("saves at the same moment all succeed", all.every((r) => r.status === 200), JSON.stringify(all));
  const land = await stored(LAND), holy = await stored(HOLY);
  check("...and none drops another", [one, ...more].every((id) => land.includes(id)) && land.length === 6 && more.every((id) => holy.includes(id)) && holy.length === 5, JSON.stringify([land, holy]));

  const mv = await A({ action: "category-move", category: LAND, key: land[1], other: land[0] }, boss5);
  check("earlier / later is saved", mv.status === 200 && (await stored(LAND)).join() === [land[1], land[0], ...land.slice(2)].join(), JSON.stringify(mv));
  check("moving past a photo that is no longer there -> layout_changed, nothing written", is(await A({ action: "category-move", category: HOLY, key: more[0], other: one }, boss5), 409, "layout_changed") && (await stored(HOLY)).join() === holy.join());
  await cat(more[0], { [LAND]: false });
  const after = await stored(LAND);
  check("removed from one category only", !after.includes(more[0]) && after.length === 5 && (await stored(HOLY)).includes(more[0]), JSON.stringify(after));

  const gone = await adm("/api/admin/site-photos", { action: "delete", id: more[1] }, boss5);
  const rest = await stored(LAND);
  const mv2 = await A({ action: "category-move", category: LAND, key: rest[0], other: rest.at(-1) }, boss5);
  check("a deleted photo leaves a harmless key", gone.status === 200 && rest.includes(more[1]) && mv2.status === 200, JSON.stringify([gone, mv2]));
  check("...and it can still be taken out", (await cat(more[1], { [LAND]: false })).status === 200 && !(await stored(LAND)).includes(more[1]));

  const res = await html("/en/resources");
  check("a category of links keeps its heading, once", res.split(">Reference sources</h2>").length === 2, res.split(">Reference sources</h2>").length);
  await mock("layout-missing?on=1");
  check("before the layout tables: 503 layout_not_ready", is(await cat(one, { [HOLY]: true }), 503, "layout_not_ready"));
  await mock("layout-missing?on=0");

  section("Supabase failing while the page is re-read");
  await mock("reset");
  const boss4 = await mkUser("boss", { role: "admin" });
  await A(hide, boss4);
  check("hidden before the outage", !has(await html("/en/history"), AGE));
  await mock("layout-down?on=1");
  await sleep(65000); // past the one minute after which the page is re-read
  await html("/en/history");
  await sleep(8000); // and past the short retry
  h = await html("/en/history");
  check("the hidden card stays hidden, the page still works", !has(h, AGE) && has(h, NAME), h.slice(0, 200));
  await mock("layout-down?on=0");

  section("new code before the layout tables exist");
  await mock("reset");
  const boss3 = await mkUser("boss", { role: "admin" });
  await mock("layout-missing?on=1");
  const no1 = await A({ action: "show", key: AGE, changes: { history: false } }, boss3);
  const no2 = await A({ action: "order", lists: { "main|history": [] } }, boss3);
  check("saving -> 503 layout_not_ready", is(no1, 503, "layout_not_ready") && is(no2, 503, "layout_not_ready"), JSON.stringify([no1, no2]));
  const temp = await P({ action: "create", section: "history", fields: { titleEn: "Temp" } }, boss3); // expires the cached pages
  h = await html("/en/history");
  check("the page is as written, places included", has(h, AGE) && order(h, AGE, NAME, ROAD) && has(h, `p:${temp.data.place.id}`));
  check("a place can still be deleted", (await P({ action: "delete", id: temp.data.place.id }, boss3)).status === 200);
  await mock("layout-missing?on=0");
}

async function main() {
  unit();
  const m = start("node", ["scripts/mock-supabase.mjs"], { MOCK_PORT: String(MOCK_PORT) }, "mock");
  await waitFor(`${MOCK}/__health`, 10000, m);
  const dir = makeClone("layout");
  section("next build");
  execFileSync("npx", ["next", "build"], { cwd: dir, env: { ...process.env, ...ENV }, stdio: "pipe" });
  const app = start("npx", ["next", "start", "-p", String(DEV_PORT)], ENV, "next-start", dir);
  try {
    await waitFor(`${APP}/api/admin/layout`, 60000, app);
    await scenarios();
    const log = app.getLog().replace(/^.*saved page layout could not be read[\s\S]*?\n\s*\}?\n/gm, "");
    check("server log: no unhandled errors", !/Unhandled|TypeError|ReferenceError/.test(log), log.split("\n").filter((l) => /⨯|Unhandled|TypeError|ReferenceError/.test(l)).slice(0, 4).join(" | "));
  } finally {
    try { process.kill(-app.pid, "SIGTERM"); } catch {}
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
