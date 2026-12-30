// The village book (/{lang}/book, posts of kind "book", migration 020): validation, search, and end to end through the real
// Next.js app (a throwaway copy of the project) against scripts/mock-supabase.mjs, also as it is BEFORE the migration.
// Run: node scripts/test-book.mjs        (about a minute; it starts its own servers: app on 3229, mock on 54392)
// Never run "next build" for this.
import { register } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MOCK_PORT = 54392;
const DEV_PORT = 3229;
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
const src = new URL("../src/", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s.startsWith("@/")) return next(${JSON.stringify(src)} + s.slice(2) + ".ts", c);
  if (s.startsWith("./") && !/\\.[a-z]+$/.test(s) && c.parentURL.endsWith(".ts")) return next(s + ".ts", c);
  return next(s, c);
}`));
const { parsePostInput, publicPostFromRow, PUBLIC_POST_COLUMNS, PUBLIC_CHAPTER_COLUMNS } = await import("../src/lib/posts.ts");
const { fetchPosts, fetchChapters, fetchChaptersForSearch } = await import("../src/lib/use-live-posts.ts");
const { buildIndex, search } = await import("../src/lib/search-index.ts");
const { resolveNav } = await import("../src/lib/nav.ts");
const SB = { url: MOCK, anon: ANON };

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

function pure() {
  section("validation (src/lib/posts.ts)");
  const p = (fields, mode = "create", ctx) => parsePostInput(fields, mode, ctx);
  const ch = { kind: "book", titleFa: "فصل آزمایشی" };
  const ok = p({ ...ch, chapterNo: 3, priority: "urgent", placeFa: "جا", eventAt: "2026-01-01T10:00:00Z" });
  check("a chapter keeps its number and drops priority, place and date", ok.ok && ok.value.chapter_no === 3 && ok.value.priority === "normal" && ok.value.place_fa === null && ok.value.event_at === null, JSON.stringify(ok));
  check("0 and 999 are allowed", p({ ...ch, chapterNo: 0 }).ok && p({ ...ch, chapterNo: 999 }).ok);
  for (const n of [undefined, null, "", -1, 1000, 1.5, "3", NaN]) {
    const r = p({ ...ch, chapterNo: n });
    check(`chapter number ${String(n)} -> bad_chapter`, !r.ok && r.error === "bad_chapter", JSON.stringify(r));
  }
  for (const kind of ["news", "blog"]) {
    const r = p({ kind, titleFa: "x", chapterNo: 3 });
    check(`${kind}: no chapter_no is sent to the database`, r.ok && !("chapter_no" in r.value), JSON.stringify(r));
  }
  check("update: publishing a chapter needs no number again", p({ published: true }, "update", { kind: "book", titleFa: "x", chapterNo: 2 }).ok);
  check("update: the number can not be removed", !p({ chapterNo: null }, "update", { kind: "book", titleFa: "x", chapterNo: 2 }).ok);
  check("update: a post turned into a chapter needs a number", !p({ kind: "book" }, "update", { kind: "news", titleFa: "x" }).ok);
  check("the live lists never ask for chapter_no", !PUBLIC_POST_COLUMNS.includes("chapter_no") && PUBLIC_CHAPTER_COLUMNS.endsWith(",chapter_no"));
  check("a row without the column reads as null", publicPostFromRow({ id: "a", kind: "book" }).chapterNo === null);

  section("search and navigation");
  const id = "11111111-1111-4111-8111-111111111111";
  const post = publicPostFromRow({ id, kind: "book", title_fa: "فصل آزمایشی", body_fa: "واژه‌ی ساختگی زنبقک" });
  const hit = search(buildIndex([post]), "زنبقک", "fa").sections[0];
  check("search finds a chapter and links to the book", hit?.entry.path === `book#chapter=${id}`, JSON.stringify(hit?.entry.path));
  check("search finds the book by its author", search(buildIndex(), "ابوتراب", "fa").sections.some((h) => h.entry.path === "book"));
  for (const lang of ["fa", "en"]) {
    const explore = resolveNav(lang).find((g) => g.id === "explore");
    check(`${lang}: the book is in the explore menu`, explore.items.some((i) => i.href === `/${lang}/book` && i.label !== "book"));
  }
}

const P = (body, u) => api("/api/admin/posts", body, { token: u?.token });
const create = (u, fields) => P({ action: "create", fields: { published: true, ...fields } }, u);
const html = async (path) => { const r = await fetch(APP + path); return { status: r.status, text: await r.text() }; };

async function scenarioBefore() {
  section("before migration 020: everything that exists keeps working");
  await mock("reset");
  await mock("book-missing?on=1");
  const boss = await mkUser("boss", { role: "admin" });
  const news = await create(boss, { kind: "news", titleFa: "خبر", priority: "urgent" });
  check("news can still be posted", news.status === 200 && news.data.post.chapterNo === null, JSON.stringify(news));
  const up = await P({ action: "update", id: news.data.post.id, fields: { kind: "blog", titleFa: "نوشته", chapterNo: 4 } }, boss);
  check("...and edited", up.status === 200 && up.data.post.kind === "blog", JSON.stringify(up));
  check("the public lists still load", (await fetchPosts(SB)).length === 1);
  const no = await create(boss, { kind: "book", titleFa: "فصل", chapterNo: 1 });
  check("a new chapter says the book is not set up", no.status === 409 && no.data.error === "book_not_ready", JSON.stringify(no));
  const turn = await P({ action: "update", id: news.data.post.id, fields: { kind: "book", chapterNo: 1 } }, boss);
  check("turning a post into a chapter says the same", turn.status === 409 && turn.data.error === "book_not_ready", JSON.stringify(turn));
  check("the book's query fails with 400 (shown as an empty book)", await fetchChapters(SB).then(() => "loaded", (e) => e.message) === "400");
  check("the search query works and finds no chapters", (await fetchChaptersForSearch(SB)).length === 0);
  const ov = await api("/api/admin/overview", {}, { token: boss.token });
  check("the admin overview still counts", ov.status === 200 && ov.data.counts.posts.blog === 1, JSON.stringify(ov));
  check("the book page is served in both languages", (await html("/fa/book")).status === 200 && (await html("/en/book")).status === 200);
}

async function scenarioAfter() {
  section("after migration 020");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const user = await mkUser("user");
  check("a member can not write a chapter", (await create(user, { kind: "book", titleFa: "x", chapterNo: 1 })).status === 403);
  const two = await create(boss, { kind: "book", titleFa: "دوم", chapterNo: 2, priority: "urgent" });
  const one = await create(boss, { kind: "book", titleFa: "یکم", chapterNo: 1 });
  await create(boss, { kind: "book", titleFa: "پیش‌نویس", chapterNo: 3, published: false });
  await create(boss, { kind: "news", titleFa: "خبر" });
  check("chapters are created, never with a priority", two.status === 200 && two.data.post.chapterNo === 2 && two.data.post.priority === "normal", JSON.stringify(two));
  const bad = await create(boss, { kind: "book", titleFa: "x", chapterNo: 1000 });
  check("the server refuses a bad number", bad.status === 400 && bad.data.error === "bad_chapter", JSON.stringify(bad));
  const chapters = await fetchChapters(SB);
  check("the book lists published chapters in order", chapters.map((c) => c.chapterNo).join() === "1,2", JSON.stringify(chapters.map((c) => c.chapterNo)));
  const lists = await fetchPosts(SB);
  check("news and home lists have no chapters", lists.length === 1 && lists[0].kind === "news", JSON.stringify(lists.map((x) => x.kind)));
  check("search gets the published chapters", (await fetchChaptersForSearch(SB)).length === 2);
  const list = await P({ action: "list", kind: "book" }, boss);
  check("the admin lists chapters and drafts", list.data.posts.length === 3, JSON.stringify(list));
  const ov = await api("/api/admin/overview", {}, { token: boss.token });
  check("chapters are not counted as news", ov.data.counts.posts.news === 1 && ov.data.counts.posts.blog === 0 && ov.data.counts.posts.drafts === 1, JSON.stringify(ov.data.counts.posts));
  const moved = await P({ action: "update", id: one.data.post.id, fields: { kind: "blog" } }, boss);
  check("a chapter turned into a blog post loses its number", moved.status === 200 && (await dump()).posts.find((r) => r.id === one.data.post.id).chapter_no === null, JSON.stringify(moved));
  const page = await html("/fa/book");
  check("the title page names the book, its author and year", page.text.includes("فرهنگ عامیانه مردم روستای سُه") && page.text.includes("حاج سید ابوتراب هاشمی سُهی") && page.text.includes("۱۳۷۳"));
  const en = await html("/en/book");
  check("...also in English", en.text.includes("Folk culture of the people of Soh") && en.text.includes("1373 (1994-95)"));
  check("the traditions page links to the book", (await html("/fa/traditions")).text.includes('href="/fa/book"'));
}

async function main() {
  pure();
  const m = start("node", ["scripts/mock-supabase.mjs"], { MOCK_PORT: String(MOCK_PORT) }, "mock");
  await waitFor(`${MOCK}/__health`, 10000, m);
  const dev = start("npx", ["next", "dev", "-p", String(DEV_PORT)], ENV, "next-dev", makeClone("book"));
  await waitFor(`${APP}/fa`, 180000, dev);
  await scenarioBefore();
  await scenarioAfter();
  const log = dev.getLog();
  check("dev server log: no unhandled server errors", !/⨯|Unhandled|TypeError|ReferenceError/.test(log), log.split("\n").filter((l) => /⨯|Unhandled|TypeError|ReferenceError/.test(l)).slice(0, 4).join(" | "));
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
