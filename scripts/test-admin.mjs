// End-to-end test for the admin area (POST /api/admin/overview | listings | posts | users, the role column, the posts table and view):
// the real Next.js app (a throwaway copy of the project) against scripts/mock-supabase.mjs.
// Run: node scripts/test-admin.mjs        (about 1-2 minutes; it starts its own servers: app on 3224, mock on 54397)
// Never run "next build" for this.
import { spawn, execFileSync } from "node:child_process";
import net from "node:net";
import { tmpdir } from "node:os";
import { readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MOCK_PORT = 54397;
const DEV_PORT = 3224;
const MOCK = `http://localhost:${MOCK_PORT}`;
const APP = `http://localhost:${DEV_PORT}`;
// Mail path under test: node scripts/test-admin.mjs (SMTP, the same kind of account the login emails use) or node scripts/test-admin.mjs --resend (Resend API).
const MAILMODE = process.argv.includes("--resend") ? "resend" : "smtp";
const SMTP_PORT = 25251;
const SVC = "svc-key";
const ANON = "anon-key";
const ENV = {
  NEXT_PUBLIC_SUPABASE_URL: MOCK,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON,
  SUPABASE_SERVICE_ROLE_KEY: SVC,
  IP_HASH_SALT: "t",
  MANAGE_CODE_SALT: "",
  CRON_SECRET: "cron-t",
  ADMIN_API_KEY: "test-admin-api-key-0123456789abcdef",
  CONTACT_NOTIFY_EMAIL: "owner@example.com, second@example.com",
  ...(MAILMODE === "resend"
    ? { RESEND_API_KEY: "re_test", RESEND_API_URL: `${MOCK}/__resend/emails` }
    : { SMTP_HOST: "127.0.0.1", SMTP_PORT: String(SMTP_PORT), SMTP_USER: "mailer@soh-village.site", SMTP_PASS: "pw-test", CONTACT_FROM_EMAIL: "Soh Village <noreply@soh-village.site>" }),
};

// ---------- a tiny fake SMTP server (AUTH PLAIN, no TLS): records every message it accepts ----------
const smtpMail = [];
const smtpState = { failRcpt: false, failAuth: false };
const decodeWord = (v) => v.replace(/=\?UTF-8\?([BQ])\?([^?]*)\?=/gi, (_, k, t) => (k.toUpperCase() === "B" ? Buffer.from(t, "base64").toString("utf8") : Buffer.from(t.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8")));
function parseRaw(raw, rcpts) {
  const i = raw.indexOf("\r\n\r\n");
  const head = raw.slice(0, i).replace(/\r\n[ \t]+/g, " ");
  const h = {};
  for (const l of head.split("\r\n")) { const k = l.indexOf(":"); if (k > 0) h[l.slice(0, k).toLowerCase()] = decodeWord(l.slice(k + 1).trim()); }
  let body = raw.slice(i + 4);
  const enc = (h["content-transfer-encoding"] || "").toLowerCase();
  if (enc === "base64") body = Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  else if (enc === "quoted-printable") body = Buffer.from(body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/gi, (_m, x) => String.fromCharCode(parseInt(x, 16))), "latin1").toString("utf8");
  return { to: rcpts, subject: h.subject, from: h.from, replyTo: h["reply-to"], text: body.replace(/\r\n/g, "\n").trimEnd() };
}
const smtpServer = net.createServer((sock) => {
  let buf = "", data = null, rcpts = [];
  sock.write("220 fake-smtp ready\r\n");
  sock.on("data", (d) => {
    buf += d.toString("latin1");
    for (;;) {
      if (data !== null) {
        const e = buf.indexOf("\r\n.\r\n");
        if (e === -1) return;
        data = buf.slice(0, e); buf = buf.slice(e + 5);
        smtpMail.push(parseRaw(data, rcpts)); data = null; rcpts = [];
        sock.write("250 queued\r\n");
        continue;
      }
      const nl = buf.indexOf("\r\n");
      if (nl === -1) return;
      const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === "EHLO" || cmd === "HELO") sock.write("250-fake-smtp\r\n250 AUTH PLAIN\r\n");
      else if (cmd === "AUTH") {
        const cred = Buffer.from(line.split(" ")[2] || "", "base64").toString("utf8").split("\0");
        sock.write(!smtpState.failAuth && cred[1] === "mailer@soh-village.site" && cred[2] === "pw-test" ? "235 ok\r\n" : "535 bad credentials\r\n");
      } else if (cmd === "MAIL") sock.write("250 ok\r\n");
      else if (cmd === "RCPT") {
        if (smtpState.failRcpt) sock.write("550 mailbox unavailable\r\n");
        else { rcpts.push((/<([^>]+)>/.exec(line) || [])[1]); sock.write("250 ok\r\n"); }
      } else if (cmd === "DATA") { data = ""; sock.write("354 go\r\n"); }
      else if (cmd === "RSET") sock.write("250 ok\r\n");
      else if (cmd === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
      else sock.write("250 ok\r\n");
    }
  });
  sock.on("error", () => {});
});
/** Every notification mail sent so far, whatever way the app sends it: { to[], subject, from, replyTo, text }. */
async function sentMails() {
  if (MAILMODE === "smtp") return smtpMail.map((m) => ({ ...m }));
  return (await dump()).resend_mail.map((m) => ({ to: m.to, subject: m.subject, from: m.from, replyTo: m.reply_to, text: m.text }));
}
const failMail = async (on) => { if (MAILMODE === "smtp") smtpState.failRcpt = on; else await mock(on ? "resend-fail?status=500" : "resend-fail"); };
const DAY = 86_400_000;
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
async function mkListing(owner, over = {}, photos = 0) {
  const res = await svcRest("listings", {
    method: "POST",
    body: JSON.stringify({ board: "market", type: "sell", category: "fruit", title: "Cherries", area: "Soh", details: "fresh", contact_kind: "phone", contact_value: "09121111111", owner_id: owner.id, images: [], status: "pending", ...over }),
  });
  const row = (await res.json())[0];
  const names = [];
  for (let i = 0; i < photos; i++) {
    const name = `abcdefghij${i}${i}.jpg`;
    await mock("put-object?" + qs({ path: `${row.id}/${name}`, type: "image/jpeg" }));
    await mock("put-object?" + qs({ path: `${row.id}/${name.replace(".jpg", "-t.jpg")}`, type: "image/jpeg" }));
    names.push(name);
  }
  if (names.length) await svcRest(`listings?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify({ images: names }) });
  return { id: row.id, names };
}
const listingRow = async (id) => (await dump()).listings.find((r) => r.id === id);
const postRow = async (id) => (await dump()).posts.find((r) => r.id === id);
const storageKeys = async (id) => (await dump()).storage.filter((k) => k.startsWith(id + "/"));

// ---------- scenarios ----------
const ROUTES = ["/api/admin/overview", "/api/admin/listings", "/api/admin/posts", "/api/admin/users", "/api/admin/playground", "/api/admin/site-photos", "/api/admin/site-places", "/api/admin/requests", "/api/admin/forum"];
const SAMPLE_BODIES = [
  ["/api/admin/overview", {}],
  ["/api/admin/listings", { action: "list", status: "all" }],
  ["/api/admin/listings", { action: "set_status", id: "11111111-1111-4111-8111-111111111111", status: "approved" }],
  ["/api/admin/listings", { action: "update", id: "11111111-1111-4111-8111-111111111111", fields: { title: "x" } }],
  ["/api/admin/posts", { action: "list" }],
  ["/api/admin/posts", { action: "create", fields: { kind: "news", titleEn: "Hi" } }],
  ["/api/admin/posts", { action: "update", id: "11111111-1111-4111-8111-111111111111", fields: { titleEn: "x" } }],
  ["/api/admin/posts", { action: "delete", id: "11111111-1111-4111-8111-111111111111" }],
  ["/api/admin/posts", { action: "image_sign", id: "11111111-1111-4111-8111-111111111111", ext: "webp" }],
  ["/api/admin/playground", { action: "list" }],
  ["/api/admin/forum", { action: "list" }],
  ["/api/admin/requests", { action: "list" }],
  ["/api/admin/site-places", { action: "create", section: "tourism", fields: { titleEn: "x" } }],
  ["/api/admin/site-photos", { action: "sign", section: "tourism", ext: "webp" }],
  ["/api/admin/playground", { action: "create", fields: { title: "x" } }],
  ["/api/admin/playground", { action: "comment_add", id: "11111111-1111-4111-8111-111111111111", body: "x" }],
  ["/api/admin/users", { action: "list" }],
  ["/api/admin/users", { action: "set_verified", userId: "11111111-1111-4111-8111-111111111111", verified: true }],
];

async function scenarioAccess() {
  section("access: 401 without token, 403 for normal users and users without a profile");
  await mock("reset");
  const normal = await mkUser("normal");
  const noProfile = await mkUser("noprofile", { profile: false });
  const boss = await mkUser("boss", { role: "admin" });
  for (const r of ROUTES) {
    const a = await adm(r, {}, null);
    check(`${r}: no token -> 401`, a.status === 401 && a.data.error === "unauthorized", JSON.stringify(a));
    const bad = await adm(r, {}, { token: "tok-" }, {});
    check(`${r}: garbage token -> 401`, bad.status === 401, JSON.stringify(bad));
  }
  let all403 = true, noLeak = true, detail = "";
  for (const [path, body] of SAMPLE_BODIES) {
    for (const [who, u] of [["normal user", normal], ["user without a profile", noProfile]]) {
      const r = await adm(path, body, u);
      if (r.status !== 403 || r.data.error !== "forbidden") { all403 = false; detail += ` ${who} ${path} ${body.action ?? ""} -> ${r.status}`; }
      if (JSON.stringify(r.data) !== JSON.stringify({ error: "forbidden" })) noLeak = false;
    }
  }
  check("every admin action: normal user and user without a profile -> 403 forbidden", all403, detail);
  check("a 403 carries no data, only the error code", noLeak);
  const nobody = await adm("/api/admin/users", { action: "list" }, normal);
  check("users list for a non-admin exposes nothing (no users, no phone, no address)", !("users" in nobody.data) && !JSON.stringify(nobody.data).includes("0912") && !JSON.stringify(nobody.data).includes("PrivateAddr"), JSON.stringify(nobody.data));
  const d = await dump();
  check("the 403 calls changed nothing (no posts created)", d.posts.length === 0);
  const garbage = await api("/api/admin/posts", null, { token: boss.token, raw: "{not json" });
  check("admin with a broken body -> 400 bad_json", garbage.status === 400 && garbage.data.error === "bad_json", JSON.stringify(garbage));
  const nonAdminGarbage = await api("/api/admin/posts", null, { token: normal.token, raw: "{not json" });
  check("non-admin with a broken body -> 403 (the body is not read before the role check)", nonAdminGarbage.status === 403, JSON.stringify(nonAdminGarbage));
  for (const r of ROUTES) {
    const u = await adm(r, { action: "nope" }, boss);
    const expectOverview = r === "/api/admin/overview";
    check(`${r}: unknown action -> 400 bad_action`, expectOverview ? u.status === 200 : u.status === 400 && u.data.error === "bad_action", JSON.stringify(u));
  }
  const ov = await adm("/api/admin/overview", {}, boss);
  check("admin overview -> 200 with counts", ov.status === 200 && ov.data.ok === true && ov.data.counts?.admins === 1 && ov.data.counts?.users === 2, JSON.stringify(ov));
}

async function scenarioRole() {
  section("the role can not be changed from the site");
  await mock("reset");
  const u = await mkUser("sneaky", { profile: false });
  const save = await api("/api/profile", { action: "save", fields: { firstName: "Sneaky", familyName: "One", phone: "09121234567", address: "Soh, Sneaky Street 1", role: "admin", verified: true } }, { token: u.token });
  check("profile save with an extra role field still works", save.status === 200 && save.data.ok === true, JSON.stringify(save));
  let row = (await dump()).profiles.find((p) => p.user_id === u.id);
  check("a new profile is stored with role 'user' and NOT verified (verified in the body is ignored)", row?.role === "user" && row.verified === false && row.verified_at === null, JSON.stringify(row));
  check("the API shows role 'user'", save.data.profile?.role === "user", JSON.stringify(save.data));
  const upd = await api("/api/profile", { action: "save", fields: { firstName: "Sneaky2", role: "admin", verified: true } }, { token: u.token });
  row = (await dump()).profiles.find((p) => p.user_id === u.id);
  check("an update with {fields:{role:'admin'}} keeps role 'user'", upd.status === 200 && row.role === "user" && row.first_name === "Sneaky2", JSON.stringify(row));
  const top = await api("/api/profile", { action: "save", role: "admin", fields: { firstName: "Sneaky3" } }, { token: u.token });
  row = (await dump()).profiles.find((p) => p.user_id === u.id);
  check("a role at the top of the body keeps role 'user'", top.status === 200 && row.role === "user", JSON.stringify(row));
  const only = await api("/api/profile", { action: "save", fields: { role: "admin" } }, { token: u.token });
  row = (await dump()).profiles.find((p) => p.user_id === u.id);
  check("a body with ONLY role changes nothing and the role stays 'user'", row.role === "user", JSON.stringify(only));
  const gate = await adm("/api/admin/overview", {}, u);
  check("...so the user is still refused by the admin area (403)", gate.status === 403, JSON.stringify(gate));
  // the owner flips the role in Supabase: the next call works at once (the role is read from the database every time)
  await mock("set-profile?" + qs({ email: u.email, field: "role", value: "admin" }));
  const after = await adm("/api/admin/overview", {}, u);
  check("after the owner sets role = admin in the database: 200 on the next call", after.status === 200, JSON.stringify(after));
  await mock("set-profile?" + qs({ email: u.email, field: "role", value: "user" }));
  const back = await adm("/api/admin/overview", {}, u);
  check("after the owner sets it back to user: 403 again", back.status === 403, JSON.stringify(back));
  const bad = await svcRest(`profiles?user_id=eq.${u.id}`, { method: "PATCH", body: JSON.stringify({ role: "superuser" }) });
  check("the database refuses any other role value (check constraint)", bad.status === 400);
}

async function scenarioListings() {
  section("admin: listings");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const maryam = await mkUser("maryam");
  const reza = await mkUser("reza");
  const a = await mkListing(maryam, { title: "Walnuts 100% fresh", details: "sweet_and, dry (new)" }, 2);
  const b = await mkListing(reza, { title: "Apples", board: "careers", type: "hiring", category: "farm", quantity: "seasonal" });
  const c = await mkListing(reza, { title: "Old chair", status: "approved", approved_at: new Date().toISOString(), expires_at: new Date(Date.now() + 50 * DAY).toISOString() }, 1);
  const noOwnerProfile = await mkUser("ghost", { profile: false });
  const e = await mkListing(noOwnerProfile, { title: "No profile ad" });

  const l1 = await adm("/api/admin/listings", { action: "list", status: "pending" }, boss);
  const ldef = await adm("/api/admin/listings", { action: "list" }, boss);
  check("list: default shows live (approved) ads, moderation is after the fact", ldef.status === 200 && (ldef.data.listings || []).every((x) => x.status === "approved") && (ldef.data.listings || []).some((x) => x.id === c.id));
  const ids1 = (l1.data.listings || []).map((x) => x.id);
  check("list: status pending shows pending ones only", l1.status === 200 && ids1.includes(a.id) && ids1.includes(b.id) && !ids1.includes(c.id) && l1.data.total === 3, JSON.stringify(l1.data).slice(0, 300));
  const first = (l1.data.listings || []).find((x) => x.id === a.id);
  check("list: poster has user id, names and phone", first?.poster?.userId === maryam.id && first.poster.firstName === "Firstmaryam" && first.poster.familyName === "Familymaryam" && /^0912/.test(first.poster.phone), JSON.stringify(first?.poster));
  check("list: a listing whose owner has no profile has poster null", (l1.data.listings.find((x) => x.id === e.id) || {}).poster === null);
  check("list: AdminListing has status, images, approvedAt (null for pending) and no owner_id / ip_hash", first && first.status === "pending" && first.images.length === 2 && first.approvedAt === null && !JSON.stringify(first).includes("owner_id") && !JSON.stringify(first).includes("ip_hash"));
  const all = await adm("/api/admin/listings", { action: "list", status: "all" }, boss);
  check("list: status all -> every listing, newest first", all.data.total === 4 && all.data.listings[0].id === e.id, JSON.stringify(all.data.listings?.map((x) => x.title)));
  const careers = await adm("/api/admin/listings", { action: "list", status: "all", board: "careers" }, boss);
  check("list: board filter", careers.data.total === 1 && careers.data.listings[0].id === b.id);
  await svcRest(`listings?id=eq.${c.id}`, { method: "PATCH", body: JSON.stringify({ status: "archived" }) });
  const arch = await adm("/api/admin/listings", { action: "list", status: "archived" }, boss);
  check("list: status archived filters archived ads (admins can see them)", arch.status === 200 && arch.data.total === 1 && arch.data.listings[0].id === c.id && arch.data.listings[0].status === "archived", JSON.stringify(arch.data).slice(0, 200));
  const archSet = await adm("/api/admin/listings", { action: "set_status", id: c.id, status: "approved" }, boss);
  const archKeep = await listingRow(c.id);
  check("set_status: archived -> approved works and keeps the existing expiry (no reset)", archSet.status === 200 && archSet.data.listing.status === "approved" && Math.abs(Date.parse(archKeep.expires_at) - (Date.now() + 50 * DAY)) < 120_000, archKeep.expires_at);
  const toArch = await adm("/api/admin/listings", { action: "set_status", id: c.id, status: "archived" }, boss);
  check("set_status: archived accepted", toArch.status === 200 && toArch.data.listing.status === "archived");
  await adm("/api/admin/listings", { action: "set_status", id: c.id, status: "approved" }, boss);
  const q1 = await adm("/api/admin/listings", { action: "list", status: "all", q: "WALNUT" }, boss);
  check("list: q matches title case-insensitively", q1.data.total === 1 && q1.data.listings[0].id === a.id, JSON.stringify(q1.data).slice(0, 200));
  const q2 = await adm("/api/admin/listings", { action: "list", status: "all", q: "dry (new)" }, boss);
  check("list: q with parentheses matches details", q2.data.total === 1 && q2.data.listings[0].id === a.id, JSON.stringify(q2));
  const q3 = await adm("/api/admin/listings", { action: "list", status: "all", q: "100%" }, boss);
  check("list: q with % is literal (not a wildcard)", q3.data.total === 1 && q3.data.listings[0].id === a.id, JSON.stringify(q3.data).slice(0, 200));
  const q4 = await adm("/api/admin/listings", { action: "list", status: "all", q: "%" }, boss);
  check("list: q '%' matches only the row that contains a percent sign", q4.data.total === 1, JSON.stringify(q4.data).slice(0, 200));
  const q5 = await adm("/api/admin/listings", { action: "list", status: "all", q: "sweet_and" }, boss);
  const q6 = await adm("/api/admin/listings", { action: "list", status: "all", q: "sweetXand" }, boss);
  check("list: q with _ is literal (sweet_and found, sweetXand not)", q5.data.total === 1 && q6.data.total === 0, `${q5.data.total} ${q6.data.total}`);
  const q7 = await adm("/api/admin/listings", { action: "list", status: "all", q: 'a,b"c\\d)' }, boss);
  check("list: commas, quotes, backslashes and brackets in q do not break the query", q7.status === 200 && q7.data.total === 0, JSON.stringify(q7));
  const badStatus = await adm("/api/admin/listings", { action: "list", status: "weird" }, boss);
  check("list: bad status -> 400 bad_status", badStatus.status === 400 && badStatus.data.error === "bad_status");
  const badBoard = await adm("/api/admin/listings", { action: "list", board: "nope" }, boss);
  check("list: bad board -> 400 bad_board", badBoard.status === 400 && badBoard.data.error === "bad_board");
  const page2 = await adm("/api/admin/listings", { action: "list", status: "all", offset: 3 }, boss);
  check("list: offset pages (4 in total, offset 3 -> 1 row, total still 4)", page2.data.listings.length === 1 && page2.data.total === 4);

  // many rows -> 50 per page
  for (let i = 0; i < 52; i++) await svcRest("listings", { method: "POST", body: JSON.stringify({ board: "market", type: "sell", category: "fruit", title: "Bulk " + i, area: "Soh", owner_id: reza.id, status: "pending" }) });
  const big1 = await adm("/api/admin/listings", { action: "list", status: "all" }, boss);
  const big2 = await adm("/api/admin/listings", { action: "list", status: "all", offset: 50 }, boss);
  check("list: 50 per page, total counts everything", big1.data.listings.length === 50 && big1.data.total === 56 && big2.data.listings.length === 6, `${big1.data.listings?.length} ${big1.data.total} ${big2.data.listings?.length}`);

  // approve
  const t0 = Date.now();
  const ap = await adm("/api/admin/listings", { action: "set_status", id: a.id, status: "approved" }, boss);
  let row = await listingRow(a.id);
  const exp = Date.parse(row.expires_at);
  check("approve: 200 with the updated AdminListing", ap.status === 200 && ap.data.listing?.status === "approved" && ap.data.listing.poster?.userId === maryam.id, JSON.stringify(ap).slice(0, 300));
  check("approve: approved_at is now and expires_at is about 30 days away", row.approved_at && Math.abs(Date.parse(row.approved_at) - t0) < 60_000 && Math.abs(exp - (t0 + 30 * DAY)) < 60_000, JSON.stringify(row));
  check("approve: the answer carries approvedAt and expiresAt", !!ap.data.listing.approvedAt && !!ap.data.listing.expiresAt);
  const pub = await anonView("public_listings", `&id=eq.${a.id}`);
  check("approve: the listing is now in the public view", (await pub.json()).length === 1);
  check("approve: photos stay", (await storageKeys(a.id)).length === 4);
  // a longer existing expiry is kept
  await svcRest(`listings?id=eq.${b.id}`, { method: "PATCH", body: JSON.stringify({ status: "rejected", approved_at: new Date(Date.now() - 5 * DAY).toISOString(), expires_at: new Date(Date.now() + 90 * DAY).toISOString() }) });
  const keepLong = await adm("/api/admin/listings", { action: "set_status", id: b.id, status: "approved" }, boss);
  row = await listingRow(b.id);
  check("approve: a longer existing expiry (90 days) is kept", keepLong.status === 200 && Math.abs(Date.parse(row.expires_at) - (Date.now() + 90 * DAY)) < 120_000, row.expires_at);
  // reject / pending keep photos
  const rej = await adm("/api/admin/listings", { action: "set_status", id: a.id, status: "rejected" }, boss);
  check("reject: 200, status rejected, photos stay", rej.status === 200 && rej.data.listing.status === "rejected" && (await storageKeys(a.id)).length === 4);
  const pubGone = await (await anonView("public_listings", `&id=eq.${a.id}`)).json();
  check("reject: no longer in the public view", pubGone.length === 0);
  const pend = await adm("/api/admin/listings", { action: "set_status", id: a.id, status: "pending" }, boss);
  check("back to pending works", pend.status === 200 && pend.data.listing.status === "pending");
  // remove
  const rem = await adm("/api/admin/listings", { action: "set_status", id: a.id, status: "removed" }, boss);
  row = await listingRow(a.id);
  check("remove: 200 status removed", rem.status === 200 && rem.data.listing.status === "removed" && row.status === "removed");
  check("remove: photos purged from storage and images emptied", (await storageKeys(a.id)).length === 0 && row.images.length === 0 && rem.data.listing.images.length === 0, JSON.stringify(await storageKeys(a.id)));
  const again = await adm("/api/admin/listings", { action: "set_status", id: a.id, status: "removed" }, boss);
  check("remove twice is fine", again.status === 200);
  // errors
  const badSt = await adm("/api/admin/listings", { action: "set_status", id: c.id, status: "deleted" }, boss);
  check("set_status: bad status -> 400 bad_status", badSt.status === 400 && badSt.data.error === "bad_status");
  const noId = await adm("/api/admin/listings", { action: "set_status", id: "nope", status: "approved" }, boss);
  check("set_status: bad id -> 404 not_found", noId.status === 404 && noId.data.error === "not_found");
  const missing = await adm("/api/admin/listings", { action: "set_status", id: "22222222-2222-4222-8222-222222222222", status: "approved" }, boss);
  check("set_status: unknown id -> 404 not_found", missing.status === 404);
  // update
  const upd = await adm("/api/admin/listings", { action: "update", id: c.id, fields: { title: "Old chair (fixed)", price: "50", status: "rejected" } }, boss);
  row = await listingRow(c.id);
  check("update: admin fixes the title and price, the status stays approved, images stay", upd.status === 200 && upd.data.listing.title === "Old chair (fixed)" && row.price === "50" && row.status === "approved" && row.images.length === 1 && upd.data.listing.status === "approved", JSON.stringify(upd).slice(0, 300));
  const updBad = await adm("/api/admin/listings", { action: "update", id: c.id, fields: { type: "nonsense" } }, boss);
  check("update: bad type -> 400 bad_type", updBad.status === 400 && updBad.data.error === "bad_type", JSON.stringify(updBad));
  const updNo = await adm("/api/admin/listings", { action: "update", id: c.id, fields: [] }, boss);
  check("update: fields not an object -> 400 bad_fields", updNo.status === 400 && updNo.data.error === "bad_fields");
  const updTitle = await adm("/api/admin/listings", { action: "update", id: c.id, fields: { title: "  " } }, boss);
  check("update: empty title -> 400 title_required", updTitle.status === 400 && updTitle.data.error === "title_required");
  // overview
  const ov = await adm("/api/admin/overview", {}, boss);
  const k = ov.data.counts;
  check("overview: counts include archived (0 here) and add up", k.listings.archived === 0 && k.listings.removed === 1 && k.listings.approved === 2 && k.listings.pending >= 50 && k.users === 3 && k.admins === 1, JSON.stringify(k));
}

async function scenarioPosts() {
  section("admin: posts (news, blog, events)");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const other = await mkUser("other", { role: "admin" });
  const post = (body, u = boss) => adm("/api/admin/posts", body, u);

  const n = await post({ action: "create", fields: { kind: "news", titleFa: "خبر اول", bodyFa: "متن", published: false } });
  check("create draft news -> 200 AdminPost, unpublished, no publishedAt", n.status === 200 && n.data.post?.kind === "news" && n.data.post.published === false && n.data.post.publishedAt === null && n.data.post.titleFa === "خبر اول", JSON.stringify(n).slice(0, 300));
  check("create: author is the admin", n.data.post.authorId === boss.id);
  const id = n.data.post.id;
  const pub0 = await (await anonView("public_posts")).json();
  check("a draft is NOT in the public_posts view", pub0.length === 0, JSON.stringify(pub0));

  const forged = await post({ action: "create", fields: { kind: "blog", titleEn: "Forged", authorId: other.id, author_id: other.id, id: "33333333-3333-4333-8333-333333333333", publishedAt: "2001-01-01T00:00:00Z", published_at: "2001-01-01T00:00:00Z", createdAt: "2001-01-01T00:00:00Z" }, author_id: other.id, authorId: other.id });
  const fr = await postRow(forged.data.post?.id);
  check("author_id / id / published_at from the client are ignored on create", forged.status === 200 && fr.author_id === boss.id && fr.id !== "33333333-3333-4333-8333-333333333333" && fr.published_at === null && !fr.created_at.startsWith("2001"), JSON.stringify(fr));

  // publish
  const t0 = Date.now();
  const p1 = await post({ action: "update", id, fields: { published: true } });
  let row = await postRow(id);
  check("publish: published true and publishedAt is now", p1.status === 200 && p1.data.post.published === true && Math.abs(Date.parse(row.published_at) - t0) < 60_000, JSON.stringify(row));
  const firstAt = row.published_at;
  const pub1 = await (await anonView("public_posts")).json();
  check("a published post is in the public view", pub1.length === 1 && pub1[0].id === id);
  check("the public view has no author_id, no published flag, no updated_at", !("author_id" in pub1[0]) && !("published" in pub1[0]) && !("updated_at" in pub1[0]) && Object.keys(pub1[0]).sort().join() === "body_en,body_fa,chapter_no,cover,cover_caption_en,cover_caption_fa,created_at,event_at,id,kind,place_en,place_fa,priority,published_at,title_en,title_fa", Object.keys(pub1[0]).join());
  const hide = await anonView("public_posts", "&author_id=eq." + boss.id);
  check("the public view refuses to be filtered on author_id (column does not exist)", hide.status === 400);
  const unp = await post({ action: "update", id, fields: { published: false } });
  const gone = await (await anonView("public_posts")).json();
  check("unpublish: gone from the public view, published_at kept", unp.status === 200 && gone.length === 0 && (await postRow(id)).published_at === firstAt);
  await sleep(30);
  await post({ action: "update", id, fields: { published: true, titleFa: "خبر اول (ویرایش)" } });
  row = await postRow(id);
  check("publish again: published_at is not moved (set once)", row.published_at === firstAt && row.title_fa === "خبر اول (ویرایش)", `${row.published_at} vs ${firstAt}`);
  const sneak = await post({ action: "update", id, fields: { titleEn: "x", publishedAt: "2001-01-01T00:00:00Z", authorId: other.id, author_id: other.id, id: "44444444-4444-4444-8444-444444444444" } });
  row = await postRow(id);
  check("update ignores client author_id / published_at / id", sneak.status === 200 && row.author_id === boss.id && row.published_at === firstAt && row.id === id);
  const other2 = await post({ action: "update", id, fields: { titleEn: "by other admin" } }, other);
  check("another admin can edit it; the author stays the first admin", other2.status === 200 && (await postRow(id)).author_id === boss.id);

  // created published at once
  const direct = await post({ action: "create", fields: { kind: "blog", titleEn: "Live blog", bodyEn: "Hello", published: true } });
  check("create with published true sets published_at at once", direct.status === 200 && direct.data.post.published === true && !!direct.data.post.publishedAt && (await anonView("public_posts")).status === 200);

  // events
  const when = new Date(Date.now() + 10 * DAY).toISOString();
  const ev = await post({ action: "create", fields: { kind: "event", titleEn: "Harvest fair", eventAt: when, placeEn: "Village square", placeFa: "میدان ده", published: true } });
  check("create event with a date and place", ev.status === 200 && ev.data.post.kind === "event" && ev.data.post.eventAt === when && ev.data.post.placeEn === "Village square" && ev.data.post.placeFa === "میدان ده", JSON.stringify(ev).slice(0, 300));
  const evNoDate = await post({ action: "create", fields: { kind: "event", titleEn: "No date" } });
  check("event without a date -> 400 event_date_required", evNoDate.status === 400 && evNoDate.data.error === "event_date_required", JSON.stringify(evNoDate));
  const toNews = await post({ action: "update", id: ev.data.post.id, fields: { kind: "news" } });
  row = await postRow(ev.data.post.id);
  check("event -> news clears event_at", toNews.status === 200 && row.kind === "news" && row.event_at === null && toNews.data.post.eventAt === null, JSON.stringify(row));
  const toEvNoDate = await post({ action: "update", id: ev.data.post.id, fields: { kind: "event" } });
  check("news -> event without a date -> 400 event_date_required", toEvNoDate.status === 400 && toEvNoDate.data.error === "event_date_required");
  const evClear = await post({ action: "create", fields: { kind: "event", titleEn: "Fair 2", eventAt: when } });
  const clearDate = await post({ action: "update", id: evClear.data.post.id, fields: { eventAt: null } });
  check("clearing the date of an event -> 400 event_date_required", clearDate.status === 400 && clearDate.data.error === "event_date_required");

  // validation
  const v = async (fields, expect, name) => {
    const r = await post({ action: "create", fields });
    check(`create: ${name} -> 400 ${expect}`, r.status === 400 && r.data.error === expect, JSON.stringify(r));
  };
  await v({ kind: "news" }, "title_required", "no title");
  await v({ kind: "news", titleFa: "   ", titleEn: "" }, "title_required", "blank titles");
  await v({ titleEn: "x" }, "bad_kind", "no kind");
  await v({ kind: "gossip", titleEn: "x" }, "bad_kind", "bad kind");
  await v({ kind: "news", titleEn: "x".repeat(141) }, "too_long", "title of 141 characters");
  await v({ kind: "news", titleEn: "x", bodyEn: "y".repeat(100001) }, "too_long", "body of 100001 characters");
  await v({ kind: "news", titleEn: "x", placeEn: "p".repeat(121) }, "too_long", "place of 121 characters");
  await v({ kind: "event", titleEn: "x", eventAt: "not a date" }, "bad_date", "bad date");
  await v({ kind: "event", titleEn: "x", eventAt: "1850-01-01T00:00:00Z" }, "bad_date", "date in year 1850");
  await v({ kind: "news", titleEn: "x", published: "yes" }, "bad_fields", "published not a boolean");
  const noFields = await post({ action: "create" });
  check("create without fields -> 400 bad_fields", noFields.status === 400 && noFields.data.error === "bad_fields");
  const okLong = await post({ action: "create", fields: { kind: "news", titleEn: "x".repeat(140), bodyEn: "y".repeat(10000) } });
  check("exact limits (140 / 10000) are accepted", okLong.status === 200);
  const updTitleGone = await post({ action: "update", id, fields: { titleFa: "", titleEn: "" } });
  check("update that would leave no title at all -> 400 title_required", updTitleGone.status === 400 && updTitleGone.data.error === "title_required");
  const updBadKind = await post({ action: "update", id, fields: { kind: "x" } });
  check("update with a bad kind -> 400 bad_kind", updBadKind.status === 400 && updBadKind.data.error === "bad_kind");
  const nf = await post({ action: "update", id: "55555555-5555-4555-8555-555555555555", fields: { titleEn: "x" } });
  check("update of an unknown post -> 404 not_found", nf.status === 404 && nf.data.error === "not_found");
  const badId = await post({ action: "delete", id: "x" });
  check("delete with a bad id -> 404 not_found", badId.status === 404);

  // list
  const l = await post({ action: "list" });
  check("list: all posts incl. drafts, newest first, with authorId", l.status === 200 && l.data.posts.length >= 5 && l.data.posts.every((p) => "authorId" in p && "published" in p) && Date.parse(l.data.posts[0].createdAt) >= Date.parse(l.data.posts.at(-1).createdAt), JSON.stringify(l.data).slice(0, 200));
  const lp = await post({ action: "list", published: false });
  check("list: published false -> drafts only", lp.data.posts.length > 0 && lp.data.posts.every((p) => p.published === false));
  const lk = await post({ action: "list", kind: "blog" });
  check("list: kind filter", lk.data.posts.length > 0 && lk.data.posts.every((p) => p.kind === "blog"));
  const lall = await post({ action: "list", kind: "all" });
  check("list: kind all is allowed", lall.status === 200 && lall.data.posts.length === l.data.posts.length);
  const lbad = await post({ action: "list", kind: "x" });
  check("list: bad kind -> 400 bad_kind", lbad.status === 400 && lbad.data.error === "bad_kind");

  // delete
  const del = await post({ action: "delete", id });
  check("delete: 200 and the row is gone", del.status === 200 && del.data.ok === true && !(await postRow(id)));
  const del2 = await post({ action: "delete", id });
  check("delete again -> 404 not_found", del2.status === 404 && del2.data.error === "not_found");

  // overview
  const ov = await adm("/api/admin/overview", {}, boss);
  const p = ov.data.counts.posts;
  const d = await dump();
  const count = (f) => d.posts.filter(f).length;
  check("overview: posts per kind and drafts match the table", p.news === count((x) => x.kind === "news") && p.blog === count((x) => x.kind === "blog") && p.event === count((x) => x.kind === "event") && p.drafts === count((x) => !x.published), JSON.stringify(p));
  // the public view never exposes a draft
  const pubNow = await (await anonView("public_posts")).json();
  check("public_posts: only published rows, no author ids anywhere", pubNow.length === count((x) => x.published) && !JSON.stringify(pubNow).includes(boss.id));
  const baseAnon = await fetch(`${MOCK}/rest/v1/posts?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
  check("the posts table itself is closed to the anon key", baseAnon.status === 401 || baseAnon.status === 403);
  // database checks (what the SQL enforces even if the route were bypassed)
  const raw = await svcRest("posts", { method: "POST", body: JSON.stringify({ kind: "event", title_en: "x" }) });
  check("the table itself refuses an event without a date (check constraint)", raw.status === 400);
  const raw2 = await svcRest("posts", { method: "POST", body: JSON.stringify({ kind: "news", title_fa: "", title_en: "" }) });
  check("the table itself refuses a post without any title", raw2.status === 400);
}

async function scenarioUsers() {
  section("admin: users");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const maryam = await mkUser("maryam");
  const reza = await mkUser("reza");
  await mkListing(maryam, { title: "one" });
  await mkListing(maryam, { title: "two" });
  await mkListing(maryam, { title: "gone", status: "removed" });
  await mkListing(reza, { title: "three" });
  const l = await adm("/api/admin/users", { action: "list" }, boss);
  const byId = Object.fromEntries((l.data.users || []).map((u) => [u.userId, u]));
  check("users list: all three, total 3", l.status === 200 && l.data.total === 3 && l.data.users.length === 3, JSON.stringify(l.data).slice(0, 200));
  check("users list: role and listing count (removed not counted)", byId[boss.id]?.role === "admin" && byId[maryam.id]?.role === "user" && byId[maryam.id].listingCount === 2 && byId[reza.id].listingCount === 1 && byId[boss.id].listingCount === 0, JSON.stringify(l.data.users));
  check("users list: names, phone, createdAt present", /^0912/.test(byId[maryam.id].phone) && byId[maryam.id].firstName === "Firstmaryam" && !!byId[maryam.id].createdAt);
  const q = await adm("/api/admin/users", { action: "list", q: "familyreza" }, boss);
  check("users q: family name, case-insensitive", q.data.total === 1 && q.data.users[0].userId === reza.id, JSON.stringify(q.data));
  const qp = await adm("/api/admin/users", { action: "list", q: byId[maryam.id].phone.slice(2, 9) }, boss);
  check("users q: part of the phone number", qp.data.users.some((u) => u.userId === maryam.id), JSON.stringify(qp.data));
  const qd = await adm("/api/admin/users", { action: "list", q: byId[maryam.id].phone.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]).slice(0, 8) }, boss);
  check("users q: Persian digits match the phone", qd.data.users.some((u) => u.userId === maryam.id), JSON.stringify(qd.data));
  const qn = await adm("/api/admin/users", { action: "list", q: "zzzz" }, boss);
  check("users q: no match -> empty list, total 0", qn.status === 200 && qn.data.total === 0 && qn.data.users.length === 0);
  const wild = await adm("/api/admin/users", { action: "list", q: "%" }, boss);
  check("users q: % is literal, so it matches nobody", wild.status === 200 && wild.data.total === 0);
  const writeTry = await adm("/api/admin/users", { action: "set_role", userId: reza.id, role: "admin" }, boss);
  check("there is no way to change a role: set_role -> 400 bad_action", writeTry.status === 400 && writeTry.data.error === "bad_action");
  const writeTry2 = await adm("/api/admin/users", { action: "update", userId: reza.id, fields: { role: "admin" } }, boss);
  check("update on users -> 400 bad_action, and the role stays user", writeTry2.status === 400 && (await dump()).profiles.find((p) => p.user_id === reza.id).role === "user");
  check("no response contains an email address", !JSON.stringify(l.data).includes("@"));

  section("admin: users: address (admins only) and verified sellers");
  check("users list: the address is returned to admins, verified false by default", /PrivateAddr/.test(byId[maryam.id].address) && byId[maryam.id].verified === false && byId[maryam.id].verifiedAt === null, JSON.stringify(byId[maryam.id]));
  const keys = JSON.stringify(Object.keys(byId[maryam.id]).sort());
  check("users list: AdminUser shape", keys === JSON.stringify(["address", "avatar", "createdAt", "familyName", "firstName", "listingCount", "phone", "role", "userId", "verified", "verifiedAt"]), keys);
  const old = await mkUser("oldie", { address: "none" });
  const lo = await adm("/api/admin/users", { action: "list", q: "familyoldie" }, boss);
  check("users list: a profile without an address shows address \"\"", lo.data.users?.[0]?.address === "" && lo.data.users[0].userId === old.id, JSON.stringify(lo.data));
  const on = await adm("/api/admin/users", { action: "set_verified", userId: maryam.id, verified: true }, boss);
  const rowOn = (await dump()).profiles.find((p) => p.user_id === maryam.id);
  check("set_verified on: 200, user returned with verified + verifiedAt, row updated", on.status === 200 && on.data.ok === true && on.data.user.userId === maryam.id && on.data.user.verified === true && !Number.isNaN(Date.parse(on.data.user.verifiedAt)) && rowOn.verified === true && !!rowOn.verified_at && on.data.user.listingCount === 2 && /PrivateAddr/.test(on.data.user.address), JSON.stringify(on.data));
  check("set_verified leaves the other fields alone", rowOn.role === "user" && rowOn.first_name === "Firstmaryam" && rowOn.phone === byId[maryam.id].phone && rowOn.address === byId[maryam.id].address);
  const vf = await adm("/api/admin/users", { action: "list", verified: true }, boss);
  const nf = await adm("/api/admin/users", { action: "list", verified: false }, boss);
  check("users list: verified filter true / false", vf.data.total === 1 && vf.data.users[0].userId === maryam.id && nf.data.users.every((u) => u.verified === false) && nf.data.total === 3, JSON.stringify([vf.data.total, nf.data.total]));
  const bf = await adm("/api/admin/users", { action: "list", verified: "yes" }, boss);
  check("users list: a non-boolean verified filter -> 400 bad_fields", bf.status === 400 && bf.data.error === "bad_fields", JSON.stringify(bf));
  const pub = (await (await anonView("public_listings")).json());
  await mkListing(maryam, { title: "verified-ad", status: "approved" });
  const pub2 = await (await anonView("public_listings")).json();
  check("public view: poster_verified true for the verified seller, false for others", pub2.find((r) => r.title === "verified-ad")?.poster_verified === true && pub2.every((r) => r.title === "verified-ad" || r.poster_verified === false), JSON.stringify(pub2.map((r) => [r.title, r.poster_verified])));
  const pubTxt = JSON.stringify(pub2) + JSON.stringify(pub);
  check("public view: no address and no phone anywhere", !pubTxt.includes("PrivateAddr") && !/0912000\d{4}/.test(pubTxt) && !pubTxt.includes("09121111111"));
  const al = await adm("/api/admin/listings", { action: "list", status: "all" }, boss);
  check("admin listings: poster.verified follows the profile; poster has no address", al.data.listings.find((x) => x.title === "verified-ad")?.poster?.verified === true && al.data.listings.find((x) => x.title === "one")?.poster?.verified === true && !JSON.stringify(al.data).includes("PrivateAddr"), JSON.stringify(al.data.listings.map((x) => [x.title, x.poster])).slice(0, 300));
  const off = await adm("/api/admin/users", { action: "set_verified", userId: maryam.id, verified: false }, boss);
  const rowOff = (await dump()).profiles.find((p) => p.user_id === maryam.id);
  check("set_verified off: verified false, verifiedAt null, row cleared", off.status === 200 && off.data.user.verified === false && off.data.user.verifiedAt === null && rowOff.verified === false && rowOff.verified_at === null, JSON.stringify(off.data));
  const again = await adm("/api/admin/users", { action: "set_verified", userId: maryam.id, verified: false }, boss);
  check("set_verified off twice is harmless", again.status === 200 && again.data.user.verified === false);
  const ghost = await adm("/api/admin/users", { action: "set_verified", userId: "33333333-3333-4333-8333-333333333333", verified: true }, boss);
  const noUuid = await adm("/api/admin/users", { action: "set_verified", userId: "nope", verified: true }, boss);
  const noBool = await adm("/api/admin/users", { action: "set_verified", userId: maryam.id, verified: "true" }, boss);
  check("set_verified: unknown user 404, bad id 404, non-boolean 400 bad_fields", ghost.status === 404 && ghost.data.error === "not_found" && noUuid.status === 404 && noBool.status === 400 && noBool.data.error === "bad_fields", JSON.stringify([ghost, noUuid, noBool]));
  const selfNormal = await adm("/api/admin/users", { action: "set_verified", userId: reza.id, verified: true }, reza);
  check("set_verified: a normal user (even on themselves) -> 403, row unchanged", selfNormal.status === 403 && (await dump()).profiles.find((p) => p.user_id === reza.id).verified === false, JSON.stringify(selfNormal));
  const adminAdr = await adm("/api/admin/listings", { action: "update", id: (await dump()).listings.find((x) => x.title === "one").id, fields: { contactValue: "0000", contactKind: "other", contactPublic: true } }, boss);
  const oneRow = (await dump()).listings.find((x) => x.title === "one");
  check("admin listing update ignores contact fields too", adminAdr.status === 200 && oneRow.contact_value === "09121111111" && oneRow.contact_public === false, JSON.stringify(oneRow));
}

async function scenarioRate() {
  section("admin: rate limit kind 'admin'");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const ok = await adm("/api/admin/overview", {}, boss);
  check("an admin call is logged as kind admin", ok.status === 200 && (await dump()).rate_events.some((e) => e.kind === "admin" && e.user_id === boss.id));
  // 600 calls per hour per user: fill the log in one batch, then the next call is refused
  const now = new Date().toISOString();
  const rows = Array.from({ length: 600 }, () => ({ ip_hash: "fill", user_id: boss.id, kind: "admin", created_at: now }));
  const fill = await svcRest("rate_events", { method: "POST", body: JSON.stringify(rows), headers: { Prefer: "return=minimal" } });
  check("(test setup) rate log filled", fill.status === 201, String(fill.status));
  const refused = await adm("/api/admin/overview", {}, boss);
  check("the 601st admin call in an hour -> 429 rate_limited", refused.status === 429 && refused.data.error === "rate_limited", JSON.stringify(refused));
  const refusedPost = await adm("/api/admin/posts", { action: "create", fields: { kind: "news", titleEn: "x" } }, boss);
  check("...for every admin route, and nothing was written", refusedPost.status === 429 && (await dump()).posts.length === 0);
  const other = await mkUser("boss2", { role: "admin" });
  const fine = await adm("/api/admin/overview", {}, other);
  check("another admin is not affected", fine.status === 200);
  await clearRate();
  const normal = await mkUser("normal");
  const rows2 = Array.from({ length: 600 }, () => ({ ip_hash: "fill", user_id: normal.id, kind: "admin", created_at: now }));
  await svcRest("rate_events", { method: "POST", body: JSON.stringify(rows2), headers: { Prefer: "return=minimal" } });
  const nr = await adm("/api/admin/overview", {}, normal);
  check("a normal user who hits the limit gets 429 (not information about the role)", nr.status === 429);
  await clearRate();
  const manage = await api("/api/my/listings", { action: "list" }, { token: boss.token });
  check("admin calls do not use up the 'manage' budget of normal routes", manage.status === 200, JSON.stringify(manage));
}

async function scenarioCovers() {
  section("admin: post priority and cover image");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const normal = await mkUser("plain");
  const post = (body, u = boss) => adm("/api/admin/posts", body, u);
  const keys = async (id) => (await dump()).post_images.filter((k) => k.startsWith(id + "/"));
  const put = async (id, name, { thumb = false, size = 10, type = "image/jpeg", age = 0 } = {}) =>
    mock("put-object?" + qs({ bucket: "post-images", path: `${id}/${thumb ? name.replace(/\.(webp|jpg)$/, "-t.$1") : name}`, size, type, age_min: age }));
  const putPair = async (id, name, o = {}) => { await put(id, name, o); await put(id, name, { ...o, thumb: true }); };

  // priority
  const def = await post({ action: "create", fields: { kind: "blog", titleEn: "Default", published: true } });
  check("priority defaults to normal", def.status === 200 && def.data.post.priority === "normal" && def.data.post.cover === null, JSON.stringify(def.data).slice(0, 200));
  const urg = await post({ action: "create", fields: { kind: "news", titleEn: "Flood", priority: "urgent", published: true } });
  check("create with priority urgent", urg.status === 200 && urg.data.post.priority === "urgent");
  const feat = await post({ action: "create", fields: { kind: "event", titleEn: "Nowruz fair", priority: "featured", eventAt: new Date(Date.now() + DAY).toISOString(), published: false } });
  check("any kind can be featured (event)", feat.status === 200 && feat.data.post.priority === "featured");
  const fid = feat.data.post.id;
  const upd = await post({ action: "update", id: fid, fields: { priority: "urgent" } });
  check("update priority", upd.status === 200 && upd.data.post.priority === "urgent" && (await postRow(fid)).priority === "urgent");
  const badP = await post({ action: "create", fields: { kind: "news", titleEn: "x", priority: "critical" } });
  check("create with an invalid priority -> 400 bad_priority", badP.status === 400 && badP.data.error === "bad_priority", JSON.stringify(badP.data));
  const badP2 = await post({ action: "update", id: fid, fields: { priority: 5 } });
  check("update with an invalid priority -> 400 bad_priority", badP2.status === 400 && badP2.data.error === "bad_priority" && (await postRow(fid)).priority === "urgent");

  // visibility in the public view
  let view = await (await anonView("public_posts")).json();
  check("view: published posts carry priority and cover, drafts are absent", view.length === 2 && view.some((r) => r.priority === "urgent" && r.cover === null) && !view.some((r) => r.id === fid), JSON.stringify(view).slice(0, 200));

  // markdown / HTML stored verbatim
  const md = "# Title\n\n**bold** [x](https://a.example) <script>alert(1)</script> ![i](http://e/i.png)\n\n> quote";
  const mdp = await post({ action: "create", fields: { kind: "blog", titleEn: "MD", bodyEn: md } });
  check("markdown and HTML text are stored verbatim (never rendered by the API)", mdp.status === 200 && mdp.data.post.bodyEn === md && (await postRow(mdp.data.post.id)).body_en === md, JSON.stringify(mdp.data).slice(0, 200));

  // cover_sign
  const id = (await post({ action: "create", fields: { kind: "blog", titleEn: "With cover", published: true } })).data.post.id;
  const ns = await post({ action: "cover_sign", id, ext: "webp" }, normal);
  check("cover_sign by a non-admin -> 403", ns.status === 403 && (await dump()).post_images.length === 0);
  const anon = await api("/api/admin/posts", { action: "cover_sign", id, ext: "webp" });
  check("cover_sign without a login -> 401", anon.status === 401);
  const unk = await post({ action: "cover_sign", id: "66666666-6666-4666-8666-666666666666", ext: "webp" });
  check("cover_sign for an unknown post -> 404", unk.status === 404 && unk.data.error === "not_found");
  const badExt = await post({ action: "cover_sign", id, ext: "png" });
  check("cover_sign with a bad extension -> 400", badExt.status === 400);
  const sg = await post({ action: "cover_sign", id, ext: "jpg" });
  check("cover_sign -> name + two signed PUT urls", sg.status === 200 && /^[a-z0-9]{12}\.jpg$/.test(sg.data.name) && sg.data.full?.method === "PUT" && sg.data.thumb?.method === "PUT" && sg.data.full.url.includes("/post-images/" + id + "/") && sg.data.thumb.url.includes("-t.jpg"), JSON.stringify(sg.data).slice(0, 300));
  const upload = async (url, bytes, type) => {
    const fd = new FormData();
    fd.append("cacheControl", "3600");
    fd.append("", new Blob([new Uint8Array(bytes)], { type }), "f");
    return (await fetch(url, { method: "PUT", body: fd })).status;
  };
  const stF = await upload(sg.data.full.url, 5000, "image/jpeg");
  const stT = await upload(sg.data.thumb.url, 2000, "image/jpeg");
  check("both signed uploads are accepted", stF === 200 && stT === 200, `${stF} ${stT}`);
  const fin = await post({ action: "update", id, fields: { cover: sg.data.name } });
  check("update cover finalises it", fin.status === 200 && fin.data.post.cover === sg.data.name && (await postRow(id)).cover === sg.data.name, JSON.stringify(fin.data).slice(0, 200));
  view = await (await anonView("public_posts", "&id=eq." + id)).json();
  check("view shows the cover of a published post", view[0]?.cover === sg.data.name);
  const pubFile = await fetch(`${MOCK}/storage/v1/object/public/post-images/${id}/${sg.data.name}`);
  check("the cover file is publicly readable", pubFile.status === 200);

  // replace
  const sg2 = await post({ action: "cover_sign", id, ext: "webp" });
  await upload(sg2.data.full.url, 4000, "image/webp");
  await upload(sg2.data.thumb.url, 1000, "image/webp");
  const rep = await post({ action: "update", id, fields: { cover: sg2.data.name } });
  const k2 = await keys(id);
  check("replacing the cover removes the old two objects", rep.status === 200 && k2.length === 2 && k2.every((k) => k.includes(sg2.data.name.split(".")[0])), JSON.stringify(k2));

  // bad names and missing objects
  const badName = await post({ action: "update", id, fields: { cover: "../etc/passwd" } });
  check("bad cover name -> 400 bad_cover", badName.status === 400 && badName.data.error === "bad_cover");
  const missing = await post({ action: "update", id, fields: { cover: "zzzzzzzzzzzz.webp" } });
  check("cover pointing to missing objects -> 400 bad_cover, old cover kept", missing.status === 400 && missing.data.error === "bad_cover" && (await postRow(id)).cover === sg2.data.name);
  await put(id, "onlyfullxxxx.webp", { type: "image/webp", age: 60 });
  const half = await post({ action: "update", id, fields: { cover: "onlyfullxxxx.webp" } });
  check("only the full file uploaded -> 400 bad_cover", half.status === 400 && half.data.error === "bad_cover");
  await putPair(id, "bigfilexxxxx.jpg", { size: 700 * 1024, age: 60 });
  const big = await post({ action: "update", id, fields: { cover: "bigfilexxxxx.jpg" } });
  check("oversize full image -> 400 bad_cover", big.status === 400 && big.data.error === "bad_cover");
  await put(id, "bigthumbxxxx.jpg", { size: 1000, age: 60 });
  await put(id, "bigthumbxxxx.jpg", { thumb: true, size: 200 * 1024, age: 60 });
  const bigT = await post({ action: "update", id, fields: { cover: "bigthumbxxxx.jpg" } });
  check("oversize thumbnail -> 400 bad_cover", bigT.status === 400 && bigT.data.error === "bad_cover");
  await putPair(id, "wrongmimexxx.jpg", { type: "image/gif", age: 60 });
  const gif = await post({ action: "update", id, fields: { cover: "wrongmimexxx.jpg" } });
  check("wrong mime type -> 400 bad_cover", gif.status === 400 && gif.data.error === "bad_cover" && (await postRow(id)).cover === sg2.data.name);

  // fresh strays survive a finalise, old ones go
  await putPair(id, "oldstrayxxxx.jpg", { age: 60 });
  await putPair(id, "freshstrayxx.jpg", { age: 0 });
  const sg3 = await post({ action: "cover_sign", id, ext: "jpg" });
  await upload(sg3.data.full.url, 3000, "image/jpeg");
  await upload(sg3.data.thumb.url, 900, "image/jpeg");
  await post({ action: "update", id, fields: { cover: sg3.data.name } });
  const k3 = await keys(id);
  check("finalising removes old leftovers but keeps fresh uploads in progress", !k3.some((k) => k.includes("oldstray")) && k3.some((k) => k.includes("freshstray")) && !k3.some((k) => k.includes(sg2.data.name.split(".")[0])) && k3.some((k) => k.includes(sg3.data.name.split(".")[0])), JSON.stringify(k3));

  // null removes
  const nul = await post({ action: "update", id, fields: { cover: null } });
  const k4 = await keys(id);
  check("cover null clears the column and removes the cover objects", nul.status === 200 && nul.data.post.cover === null && !k4.some((k) => k.includes(sg3.data.name.split(".")[0])), JSON.stringify(k4));

  // draft + cover never public; delete removes objects
  const dr = (await post({ action: "create", fields: { kind: "news", titleEn: "Draft with cover" } })).data.post.id;
  await putPair(dr, "draftcoverxx.webp", { type: "image/webp" });
  const dfin = await post({ action: "update", id: dr, fields: { cover: "draftcoverxx.webp", priority: "urgent" } });
  view = await (await anonView("public_posts")).json();
  check("a draft with cover + urgent priority is never in the view", dfin.status === 200 && !view.some((r) => r.id === dr));
  await post({ action: "update", id: dr, fields: { published: true } });
  view = await (await anonView("public_posts", "&id=eq." + dr)).json();
  check("once published, priority and cover show in the view", view[0]?.priority === "urgent" && view[0]?.cover === "draftcoverxx.webp");
  const del = await post({ action: "delete", id: dr });
  check("delete removes the post's objects", del.status === 200 && (await keys(dr)).length === 0 && !(await postRow(dr)));

  // folder cap
  const capId = (await post({ action: "create", fields: { kind: "news", titleEn: "Cap" } })).data.post.id;
  for (let i = 0; i < 3; i++) await putPair(capId, `capstrayxxx${i}.jpg`, { age: 0 });
  const capped = await post({ action: "cover_sign", id: capId, ext: "jpg" });
  check("a folder full of fresh strays refuses another sign (cover_busy)", capped.status === 400 && capped.data.error === "cover_busy", JSON.stringify(capped.data));
}

// ---------- main ----------
// Browser-style signed upload: multipart PUT like storage-js.
async function putSigned(url, bytes, type = "image/webp") {
  const fd = new FormData();
  fd.append("cacheControl", "3600");
  fd.append("", new Blob([new Uint8Array(bytes)], { type }), "f");
  return (await fetch(url, { method: "PUT", body: fd })).status;
}

async function scenarioTextImages() {
  section("admin: cover captions and images inside a post's text");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const normal = await mkUser("plain");
  const post = (body, u = boss) => adm("/api/admin/posts", body, u);
  const bodyKeys = async (id) => (await dump()).post_images.filter((k) => k.startsWith(`b/${id}/`));

  // captions
  const mk = await post({ action: "create", fields: { kind: "blog", titleEn: "Captions", published: true, coverCaptionFa: "  دره‌ی سه  ", coverCaptionEn: "The Soh valley" } });
  const id = mk.data.post?.id;
  check("create with cover captions", mk.status === 200 && mk.data.post.coverCaptionFa === "دره‌ی سه" && mk.data.post.coverCaptionEn === "The Soh valley", JSON.stringify(mk.data).slice(0, 200));
  const view = await (await anonView("public_posts", "&id=eq." + id)).json();
  check("public view carries the captions", view[0]?.cover_caption_en === "The Soh valley" && view[0]?.cover_caption_fa === "دره‌ی سه", JSON.stringify(view).slice(0, 200));
  const clr = await post({ action: "update", id, fields: { coverCaptionEn: "" } });
  check("an empty caption removes it", clr.status === 200 && clr.data.post.coverCaptionEn === null && clr.data.post.coverCaptionFa === "دره‌ی سه");
  const long = await post({ action: "update", id, fields: { coverCaptionEn: "x".repeat(1001) } });
  check("a caption over 1000 characters -> 400 too_long", long.status === 400 && long.data.error === "too_long", JSON.stringify(long.data));

  // image_sign / image_list
  check("image_sign by a non-admin -> 403", (await post({ action: "image_sign", id, ext: "webp" }, normal)).status === 403);
  check("image_sign without a login -> 401", (await api("/api/admin/posts", { action: "image_sign", id, ext: "webp" })).status === 401);
  check("image_sign for an unknown post -> 404", (await post({ action: "image_sign", id: "66666666-6666-4666-8666-666666666666", ext: "webp" })).status === 404);
  check("image_sign with a bad extension -> 400", (await post({ action: "image_sign", id, ext: "png" })).status === 400);
  const sg = await post({ action: "image_sign", id, ext: "webp" });
  check("image_sign -> name + one signed PUT url in b/<id>/", sg.status === 200 && /^[a-z0-9]{12}\.webp$/.test(sg.data.name) && sg.data.upload?.method === "PUT" && sg.data.upload.url.includes(`/post-images/b/${id}/`), JSON.stringify(sg.data).slice(0, 300));
  check("the signed upload is accepted", (await putSigned(sg.data.upload.url, 5000)) === 200);
  const pub = await fetch(`${MOCK}/storage/v1/object/public/post-images/b/${id}/${sg.data.name}`);
  check("the text image is publicly readable", pub.status === 200);
  const ls = await post({ action: "image_list", id });
  check("image_list shows it", ls.status === 200 && ls.data.images.length === 1 && ls.data.images[0] === sg.data.name, JSON.stringify(ls.data));

  // the cover cleanup never touches the text images
  const cs = await post({ action: "cover_sign", id, ext: "webp" });
  await putSigned(cs.data.full.url, 4000); await putSigned(cs.data.thumb.url, 1000);
  const cf = await post({ action: "update", id, fields: { cover: cs.data.name } });
  check("setting a cover leaves the text image alone", cf.status === 200 && (await bodyKeys(id)).length === 1);

  // clean-up of unreferenced text images on a text change: an old unused one goes, a fresh one and a used one stay
  const used = sg.data.name;
  await mock("put-object?" + qs({ bucket: "post-images", path: `b/${id}/oldunusedxxx.webp`, type: "image/webp", age_min: 60 * 30 }));
  await mock("put-object?" + qs({ bucket: "post-images", path: `b/${id}/freshunusedx.webp`, type: "image/webp", age_min: 5 }));
  const up = await post({ action: "update", id, fields: { bodyEn: `Hello\n\n![The valley](img:${used})\n\nBye` } });
  const left = (await bodyKeys(id)).map((k) => k.split("/")[2]).sort();
  check("a text change removes old unused images only", up.status === 200 && left.join() === [used, "freshunusedx.webp"].sort().join(), JSON.stringify(left));
  check("the text is stored verbatim with the image line", (await postRow(id)).body_en.includes(`![The valley](img:${used})`));

  // cap per post
  for (let i = 0; i < 40; i++) await mock("put-object?" + qs({ bucket: "post-images", path: `b/${id}/cap${String(i).padStart(9, "0")}.webp`, type: "image/webp" }));
  const over = await post({ action: "image_sign", id, ext: "webp" });
  check("more than 40 text images -> 400 too_many_post_images", over.status === 400 && over.data.error === "too_many_post_images", JSON.stringify(over.data));

  // delete removes everything
  const del = await post({ action: "delete", id });
  check("delete removes the cover pair and every text image", del.status === 200 && (await dump()).post_images.filter((k) => k.includes(id)).length === 0);
}

async function scenarioPlayground() {
  section("admin: playground pages, images and comments");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const other = await mkUser("other", { role: "admin" });
  const normal = await mkUser("plain");
  const pg = (body, u = boss) => adm("/api/admin/playground", body, u);

  // access
  for (const u of [normal]) check("non-admin -> 403", (await pg({ action: "list" }, u)).status === 403);
  check("no login -> 401", (await api("/api/admin/playground", { action: "list" })).status === 401);

  // create / list / get / update
  const mk = await pg({ action: "create", fields: { title: "  Village page  ", body: "# Hello\n\nText", lang: "en" } });
  const id = mk.data.page?.id;
  check("create a page", mk.status === 200 && mk.data.page.title === "Village page" && mk.data.page.lang === "en" && mk.data.page.authorName === "Firstboss Familyboss", JSON.stringify(mk.data).slice(0, 250));
  const bad = await pg({ action: "create", fields: { title: "x", lang: "de" } });
  check("a bad language -> 400", bad.status === 400 && bad.data.error === "bad_fields");
  const big = await pg({ action: "create", fields: { title: "x", body: "y".repeat(200001) } });
  check("a body over 200000 -> 400 too_long", big.status === 400 && big.data.error === "too_long");
  const list = await pg({ action: "list" }, other);
  check("another admin sees the page in the list, without its text", list.status === 200 && list.data.pages.length === 1 && list.data.pages[0].id === id && list.data.pages[0].body === undefined && list.data.pages[0].comments === 0, JSON.stringify(list.data).slice(0, 250));
  const upd = await pg({ action: "update", id, fields: { body: "# Hello\n\nChanged", lang: "fa" } }, other);
  check("another admin can edit it", upd.status === 200 && upd.data.page.body.endsWith("Changed") && upd.data.page.lang === "fa" && upd.data.page.authorName !== "");
  check("unknown page -> 404", (await pg({ action: "get", id: "66666666-6666-4666-8666-666666666666" })).status === 404);

  // never public
  for (const t of ["playground_pages", "playground_comments"]) {
    const r = await fetch(`${MOCK}/rest/v1/${t}?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
    check(`${t} is not readable with the public key`, r.status === 401, String(r.status));
  }

  // images: private
  const sg = await pg({ action: "image_sign", id, ext: "webp" });
  check("image_sign -> a signed PUT url in <id>/", sg.status === 200 && sg.data.upload?.url.includes(`/playground-images/${id}/`), JSON.stringify(sg.data).slice(0, 250));
  check("the upload is accepted", (await putSigned(sg.data.upload.url, 6000)) === 200);
  check("the picture has no public address", (await fetch(`${MOCK}/storage/v1/object/public/playground-images/${id}/${sg.data.name}`)).status === 404);
  const got = await pg({ action: "get", id });
  const img = got.data.images?.find((i) => i.name === sg.data.name);
  check("get returns a signed address for it", got.status === 200 && !!img && img.url.includes("token="), JSON.stringify(got.data.images));
  const signed = img ? await fetch(img.url) : null;
  check("the signed address serves the picture", signed?.status === 200 && (await signed.arrayBuffer()).byteLength === 6000);
  check("a tampered token does not", img ? (await fetch(img.url.replace(/token=[0-9a-f]+/, "token=00000000"))).status === 400 : false);
  const noext = await pg({ action: "image_sign", id, ext: "png" });
  check("bad extension -> 400", noext.status === 400);
  for (let i = 0; i < 39; i++) await mock("put-object?" + qs({ bucket: "playground-images", path: `${id}/cap${String(i).padStart(9, "0")}.webp`, type: "image/webp" }));
  const over = await pg({ action: "image_sign", id, ext: "webp" });
  check("more than 40 pictures -> 400 too_many_page_images", over.status === 400 && over.data.error === "too_many_page_images", JSON.stringify(over.data));

  // comments
  const c1 = await pg({ action: "comment_add", id, body: "  Please fix the title  ", quote: "Changed" }, other);
  check("add a comment with a quote", c1.status === 200 && c1.data.comment.body === "Please fix the title" && c1.data.comment.quote === "Changed" && c1.data.comment.resolved === false && c1.data.comment.authorName.includes("other"), JSON.stringify(c1.data).slice(0, 250));
  check("an empty comment -> 400 bad_comment", (await pg({ action: "comment_add", id, body: "   " })).data.error === "bad_comment");
  check("a comment over 10000 -> 400 bad_comment", (await pg({ action: "comment_add", id, body: "z".repeat(10001) })).data.error === "bad_comment");
  check("a quote over 300 -> 400 too_long", (await pg({ action: "comment_add", id, body: "ok", quote: "q".repeat(301) })).data.error === "too_long");
  check("a comment on an unknown page -> 404", (await pg({ action: "comment_add", id: "66666666-6666-4666-8666-666666666666", body: "x" })).status === 404);
  const cid = c1.data.comment.id;
  const rs = await pg({ action: "comment_resolve", commentId: cid, resolved: true });
  check("resolve a comment", rs.status === 200 && rs.data.comment.resolved === true);
  check("resolve needs a boolean", (await pg({ action: "comment_resolve", commentId: cid, resolved: "yes" })).status === 400);
  const l2 = await pg({ action: "list" });
  check("the list counts comments and open ones", l2.data.pages[0].comments === 1 && l2.data.pages[0].open === 0, JSON.stringify(l2.data.pages[0]));
  const g2 = await pg({ action: "get", id });
  check("get returns the comments oldest first", g2.data.comments.length === 1 && g2.data.comments[0].id === cid);
  const dc = await pg({ action: "comment_delete", commentId: cid }, other);
  check("delete a comment", dc.status === 200 && (await dump()).playground_comments.length === 0);
  check("delete again -> 404", (await pg({ action: "comment_delete", commentId: cid })).status === 404);

  // delete the page: comments and pictures go too
  await pg({ action: "comment_add", id, body: "to be cascaded" });
  const del = await pg({ action: "delete", id });
  const d = await dump();
  check("delete removes the page, its comments and its pictures", del.status === 200 && d.playground_pages.length === 0 && d.playground_comments.length === 0 && d.playground_images.filter((k) => k.startsWith(id)).length === 0, JSON.stringify([d.playground_pages.length, d.playground_comments.length, d.playground_images.length]));

  // the static key works too
  const kmk = await api("/api/admin/playground", { action: "create", fields: { title: "From the key", body: "hi", lang: "en" } }, { token: ENV.ADMIN_API_KEY });
  const kc = kmk.data.page ? await api("/api/admin/playground", { action: "comment_add", id: kmk.data.page.id, body: "from a script" }, { token: ENV.ADMIN_API_KEY }) : null;
  check("the API key can create a page and comment (named API)", kmk.status === 200 && kmk.data.page.authorName === "API" && kc?.status === 200 && kc.data.comment.authorName === "API", JSON.stringify([kmk.data, kc?.data]).slice(0, 300));
}

async function scenarioAdPhotos() {
  section("admin: add and remove photos on any ad");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const normal = await mkUser("plain");
  const owner = await mkUser("owner");
  const ad = await mkListing(owner, { status: "approved" }, 1);
  const L = (body, u = boss) => adm("/api/admin/listings", body, u);
  const keys = async () => (await dump()).storage.filter((k) => k.startsWith(ad.id + "/"));

  check("image_sign by a non-admin -> 403", (await L({ action: "image_sign", id: ad.id, items: [{ ext: "webp" }] }, normal)).status === 403);
  check("image_sign without items -> 400 bad_images", (await L({ action: "image_sign", id: ad.id, items: [] })).data.error === "bad_images");
  check("image_sign with a bad extension -> 400 bad_images", (await L({ action: "image_sign", id: ad.id, items: [{ ext: "png" }] })).data.error === "bad_images");
  check("image_sign for an unknown ad -> 404", (await L({ action: "image_sign", id: "66666666-6666-4666-8666-666666666666", items: [{ ext: "webp" }] })).status === 404);
  const sg = await L({ action: "image_sign", id: ad.id, items: [{ ext: "webp" }, { ext: "jpg" }] });
  check("image_sign -> two pairs of signed urls", sg.status === 200 && sg.data.files.length === 2 && sg.data.files.every((f) => f.full.url.includes(ad.id) && f.thumb.url.includes("-t.")), JSON.stringify(sg.data).slice(0, 250));
  for (const f of sg.data.files) {
    const t = f.name.endsWith(".webp") ? "image/webp" : "image/jpeg";
    await putSigned(f.thumb.url, 800, t); await putSigned(f.full.url, 3000, t);
  }
  const names = [...ad.names, ...sg.data.files.map((f) => f.name)];
  const up = await L({ action: "update", id: ad.id, fields: { images: names } });
  check("update with images adds the photos", up.status === 200 && up.data.listing.images.length === 3 && (await listingRow(ad.id)).images.length === 3, JSON.stringify(up.data).slice(0, 200));
  const bad = await L({ action: "update", id: ad.id, fields: { images: [...names, "zzzzzzzzzzzz.webp"] } });
  check("a name that was never uploaded -> 400 bad_images", bad.status === 400 && bad.data.error === "bad_images");
  const rm = await L({ action: "update", id: ad.id, fields: { images: [names[1], names[2]] } });
  const left = await keys();
  check("removing a photo deletes its two files", rm.status === 200 && rm.data.listing.images.length === 2 && left.length === 4 && !left.some((k) => k.includes(names[0].split(".")[0])), JSON.stringify(left));
  const both = await L({ action: "update", id: ad.id, fields: { title: "New title", images: [names[1]] } });
  check("text and photos can change in one call", both.status === 200 && both.data.listing.title === "New title" && both.data.listing.images.length === 1);
  check("a poster's own ad status is untouched", (await listingRow(ad.id)).status === "approved");
  const rej = await L({ action: "set_status", id: ad.id, status: "rejected" });
  const onRej = await L({ action: "image_sign", id: ad.id, items: [{ ext: "webp" }] });
  check("photos of a taken-down ad can still be managed", rej.status === 200 && onRej.status === 200);
  await L({ action: "set_status", id: ad.id, status: "removed" });
  check("a removed ad cannot get photos -> 409", (await L({ action: "image_sign", id: ad.id, items: [{ ext: "webp" }] })).status === 409 && (await L({ action: "update", id: ad.id, fields: { images: [] } })).status === 409);
  // the poster's own route still works (it shares the signing code)
  const ad2 = await mkListing(owner, { status: "approved" }, 0);
  const own = await api("/api/listings/images", { listingId: ad2.id, items: [{ ext: "webp" }] }, { token: owner.token });
  check("the poster's own photo signing still works", own.status === 200 && own.data.files?.length === 1, JSON.stringify(own.data).slice(0, 200));
}

async function scenarioSitePhotos() {
  section("admin: site photos (boxes, extra photos, gallery)");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const normal = await mkUser("plain");
  const S = (body, u = boss) => adm("/api/admin/site-photos", body, u);
  const files = async () => (await dump()).site_photos_files;
  const view = async (q = "") => (await (await anonView("public_site_photos", q)).json());

  check("non-admin -> 403", (await S({ action: "sign", section: "tourism", ext: "webp" }, normal)).status === 403);
  check("no login -> 401", (await api("/api/admin/site-photos", { action: "sign", section: "tourism", ext: "webp" })).status === 401);
  check("an unknown section -> 400", (await S({ action: "sign", section: "nope", ext: "webp" })).status === 400);
  check("a bad extension -> 400", (await S({ action: "sign", section: "tourism", ext: "png" })).status === 400);

  const upload = async (section, bytes = 4000) => {
    const sg = await S({ action: "sign", section, ext: "webp" });
    const st = sg.status === 200 ? await putSigned(sg.data.upload.url, bytes) : 0;
    return { sg, st, name: sg.data?.name };
  };
  const a = await upload("tourism");
  check("sign -> signed PUT into <section>/ and the upload is accepted", a.sg.status === 200 && a.sg.data.upload.url.includes("/site-photos/tourism/") && a.st === 200, JSON.stringify(a.sg.data).slice(0, 200));

  // fills the box "golileh" (a shot of the tourism section)
  const mk = await S({ action: "create", section: "tourism", shotId: "golileh", fields: { file: a.name, width: 1280, height: 720, captionFa: "  بقعه  ", captionEn: "The shrine", credit: "Al", license: "CC BY 4.0" } });
  check("create fills a box", mk.status === 200 && mk.data.photo.shotId === "golileh" && mk.data.photo.captionFa === "بقعه" && mk.data.photo.license === "CC BY 4.0", JSON.stringify(mk.data).slice(0, 250));
  check("the same stored file cannot be used by a second photo -> 400 bad_cover", (await S({ action: "create", section: "tourism", shotId: "golileh", fields: { file: a.name, width: 1280, height: 720, credit: "Al" } })).data.error === "bad_cover");
  const a2f = await upload("tourism");
  const mk2 = await S({ action: "create", section: "tourism", shotId: "golileh", fields: { file: a2f.name, width: 1280, height: 720, credit: "Al" } });
  check("create works with the default licence", mk2.status === 200 && mk2.data.photo.license === "Used with permission", JSON.stringify(mk2.data).slice(0, 250));
  const id1 = mk2.data.photo?.id;

  // validation
  const b = await upload("tourism");
  check("a box of another section -> 400", (await S({ action: "create", section: "tourism", shotId: "carpet", fields: { file: b.name, width: 10, height: 10, credit: "x" } })).status === 400);
  check("an unknown box -> 400", (await S({ action: "create", section: "tourism", shotId: "nothing", fields: { file: b.name, width: 10, height: 10, credit: "x" } })).status === 400);
  check("a file that was never uploaded -> 400 bad_cover", (await S({ action: "create", section: "tourism", fields: { file: "zzzzzzzzzzzz.webp", width: 10, height: 10, credit: "x" } })).data.error === "bad_cover");
  check("a missing credit -> 400 bad_fields", (await S({ action: "create", section: "tourism", fields: { file: b.name, width: 10, height: 10, credit: "  " } })).data.error === "bad_fields");
  check("bad dimensions -> 400", (await S({ action: "create", section: "tourism", fields: { file: b.name, width: 0, height: 10, credit: "x" } })).status === 400);
  check("a caption over 20000 -> 400 too_long", (await S({ action: "create", section: "tourism", fields: { file: b.name, width: 10, height: 10, credit: "x", captionEn: "c".repeat(20001) } })).data.error === "too_long");

  // multi-line Markdown captions are kept (line breaks, lists), blank-line runs shrink, edges are trimmed
  const m = await upload("tourism");
  const ml = await S({ action: "create", section: "tourism", fields: { file: m.name, width: 10, height: 10, credit: "x", captionEn: "  Line one\n\n\n\n**Line two**  \r\n- a\n- b\n" } });
  check("a multi-line Markdown caption is stored with its line breaks", ml.status === 200 && ml.data.photo.captionEn === "Line one\n\n**Line two**\n- a\n- b", JSON.stringify(ml.data.photo?.captionEn));
  const longOk = await S({ action: "update", id: ml.data.photo.id, fields: { captionFa: "ن".repeat(20000) } });
  check("a caption of exactly 20000 characters is accepted", longOk.status === 200 && longOk.data.photo.captionFa.length === 20000);
  await S({ action: "delete", id: ml.data.photo.id });

  // an extra photo (no box), then the public view (what the section page and the gallery read)
  const ex = await S({ action: "create", section: "tourism", fields: { file: b.name, width: 800, height: 600, captionEn: "Extra", credit: "Sara" } });
  check("create an extra photo (no box)", ex.status === 200 && ex.data.photo.shotId === null);
  const v = await view();
  check("the public view lists them without author_id", v.length === 3 && !("author_id" in v[0]) && v.filter((r) => r.shot_id === "golileh").length === 2 && v.some((r) => r.shot_id === null && r.section === "tourism"), JSON.stringify(v).slice(0, 300));
  check("the file is public", (await fetch(`${MOCK}/storage/v1/object/public/site-photos/tourism/${b.name}`)).status === 200);
  check("an extra photo can go to the village section too", (await S({ action: "create", section: "village", fields: { file: (await upload("village")).name, width: 100, height: 100, credit: "x" } })).status === 200);

  // update + delete
  const up = await S({ action: "update", id: id1, fields: { captionEn: "Updated", credit: "Nasrin" } });
  check("update captions and credit", up.status === 200 && up.data.photo.captionEn === "Updated" && up.data.photo.credit === "Nasrin");
  check("update with nothing -> 400", (await S({ action: "update", id: id1, fields: {} })).status === 400);
  const before = (await files()).length;
  const del = await S({ action: "delete", id: ex.data.photo.id });
  check("delete removes the row and its file", del.status === 200 && (await view()).length === 3 && (await files()).length === before - 1, String((await files()).length));
  check("delete again -> 404", (await S({ action: "delete", id: ex.data.photo.id })).status === 404);

  // sets: several angles of one event share one caption (one card on the page), but each is its own row (own gallery tile)
  const h = await upload("tourism");
  const head = await S({ action: "create", section: "tourism", shotId: "yusuf", fields: { file: h.name, width: 1280, height: 720, captionFa: "نمای اول", captionEn: "View one", credit: "Al", license: "CC BY 4.0" } });
  check("a first photo has no set yet", head.status === 200 && head.data.photo.groupId === null);
  const a1 = await upload("tourism"), a2 = await upload("tourism");
  const ang1 = await S({ action: "create", section: "tourism", groupId: head.data.photo.id, fields: { file: a1.name, width: 800, height: 600, captionEn: "IGNORED", credit: "Someone else" } });
  check("an angle joins the set and takes its box, captions, credit and licence", ang1.status === 200 && ang1.data.photo.groupId === head.data.photo.id && ang1.data.photo.shotId === "yusuf" && ang1.data.photo.captionEn === "View one" && ang1.data.photo.captionFa === "نمای اول" && ang1.data.photo.credit === "Al" && ang1.data.photo.license === "CC BY 4.0", JSON.stringify(ang1.data).slice(0, 300));
  const ang2 = await S({ action: "create", section: "tourism", groupId: ang1.data.photo.id, fields: { file: a2.name, width: 800, height: 600 } });
  check("joining through another member of the set uses the same set id", ang2.status === 200 && ang2.data.photo.groupId === head.data.photo.id);
  const wrong = await upload("stay");
  check("an angle of a photo from another section -> 400", (await S({ action: "create", section: "stay", groupId: head.data.photo.id, fields: { file: wrong.name, width: 10, height: 10 } })).status === 400);
  check("an unknown or malformed groupId -> 400", (await S({ action: "create", section: "tourism", groupId: "66666666-6666-4666-8666-666666666666", fields: { file: a1.name, width: 10, height: 10 } })).status === 400 && (await S({ action: "create", section: "tourism", groupId: "nope", fields: { file: a1.name, width: 10, height: 10 } })).status === 400);
  const setRows = (await view("&shot_id=eq.yusuf")).sort((x, y) => x.created_at < y.created_at ? -1 : 1);
  check("the public view lists every angle as its own row (gallery tiles) with the set id", setRows.length === 3 && setRows.filter((r) => r.group_id === head.data.photo.id).length === 2 && new Set(setRows.map((r) => r.file)).size === 3, JSON.stringify(setRows.map((r) => [r.file, r.group_id])));
  const only = await S({ action: "update", id: ang2.data.photo.id, fields: { captionEn: "Only this angle" } });
  const onlyRows = await view("&shot_id=eq.yusuf");
  check("editing one photo changes only that photo", only.status === 200 && onlyRows.length === 3 && onlyRows.filter((r) => r.caption_en === "Only this angle").length === 1, JSON.stringify(onlyRows.map((r) => r.caption_en)));
  const edit = await S({ action: "update", scope: "set", id: ang2.data.photo.id, fields: { captionEn: "View one (all angles)", credit: "Al's archive" } });
  const after = await view("&shot_id=eq.yusuf");
  check("“apply to all photos” changes the whole set", edit.status === 200 && after.length === 3 && after.every((r) => r.caption_en === "View one (all angles)" && r.credit === "Al's archive" && r.caption_fa === "نمای اول"), JSON.stringify(after.map((r) => [r.caption_en, r.credit])));
  const delHead = await S({ action: "delete", id: head.data.photo.id });
  check("removing the first photo keeps the other angles together", delHead.status === 200 && (await view("&shot_id=eq.yusuf")).length === 2);
  const a3 = await upload("tourism");
  const ang3 = await S({ action: "create", section: "tourism", groupId: ang1.data.photo.id, fields: { file: a3.name, width: 800, height: 600 } });
  check("a new angle can still join after the first photo is gone", ang3.status === 200 && ang3.data.photo.groupId === head.data.photo.id && ang3.data.photo.captionEn === "View one (all angles)", JSON.stringify(ang3.data).slice(0, 200));

  // limits
  const cap = await mkUser("cap", { role: "admin" });
  let last = null;
  for (let i = 0; i < 21; i++) {
    const u = await upload("stay");
    last = await S({ action: "create", section: "stay", shotId: "stay", fields: { file: u.name, width: 10, height: 10, credit: "x" } }, cap);
  }
  check("more than 20 photos in one box -> 400 too_many_site_photos", last.status === 400 && last.data.error === "too_many_site_photos", JSON.stringify(last.data));
  check("the public view of the table is anon-only; the base table is not public", (await fetch(`${MOCK}/rest/v1/site_photos?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } })).status === 401);
}

async function scenarioRemoveAvatar() {
  section("admin: remove a user's profile picture");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const normal = await mkUser("plain");
  const target = await mkUser("target");
  await mock("set-profile?" + qs({ email: target.email, field: "avatar", value: "abcdefghij12.webp" }));
  await mock("put-object?" + qs({ bucket: "avatars", path: `${target.id}/abcdefghij12.webp`, type: "image/webp", size: 500 }));
  await mock("put-object?" + qs({ bucket: "avatars", path: `${target.id}/strayfileab12.webp`, type: "image/webp", size: 500 }));
  const U = (body, u = boss) => adm("/api/admin/users", body, u);
  const files = async () => (await dump()).avatars.filter((k) => k.startsWith(target.id + "/"));

  const ls = await U({ action: "list", q: "Familytarget" });
  check("the list carries the avatar name", ls.status === 200 && ls.data.users[0]?.avatar === "abcdefghij12.webp", JSON.stringify(ls.data).slice(0, 250));
  check("non-admin -> 403", (await U({ action: "remove_avatar", userId: target.id }, normal)).status === 403 && (await files()).length === 2);
  check("no login -> 401", (await api("/api/admin/users", { action: "remove_avatar", userId: target.id })).status === 401);
  check("a bad id -> 404", (await U({ action: "remove_avatar", userId: "nope" })).status === 404);
  check("a user without a profile -> 404", (await U({ action: "remove_avatar", userId: "66666666-6666-4666-8666-666666666666" })).status === 404);
  const rm = await U({ action: "remove_avatar", userId: target.id });
  const row = (await dump()).profiles.find((p) => p.user_id === target.id);
  check("remove_avatar clears the column and deletes the files", rm.status === 200 && rm.data.user.avatar === null && row.avatar === null && (await files()).length === 0, JSON.stringify([rm.data, await files()]).slice(0, 300));
  check("the rest of the profile is untouched", row.first_name === "Firsttarget" && row.phone === rm.data.user.phone);
  check("removing again is fine", (await U({ action: "remove_avatar", userId: target.id })).status === 200);
}

async function scenarioSitePlaces() {
  section("admin: places on cards, extra places, food section");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const normal = await mkUser("plain");
  const P = (body, u = boss) => adm("/api/admin/site-places", body, u);
  const S = (body, u = boss) => adm("/api/admin/site-photos", body, u);
  const pview = async (q = "") => (await (await anonView("public_site_places", q)).json());
  const phview = async (q = "") => (await (await anonView("public_site_photos", q)).json());
  const upload = async (sec) => {
    const sg = await S({ action: "sign", section: sec, ext: "webp" });
    await putSigned(sg.data.upload.url, 3000);
    return sg.data.name;
  };

  check("non-admin -> 403", (await P({ action: "create", section: "food", fields: { titleEn: "x" } }, normal)).status === 403);
  check("no login -> 401", (await api("/api/admin/site-places", { action: "create", section: "food", fields: { titleEn: "x" } })).status === 401);
  check("an unknown section -> 400", (await P({ action: "create", section: "nope", fields: { titleEn: "x" } })).status === 400);
  check("a place without a name -> 400 title_required", (await P({ action: "create", section: "food", fields: { textEn: "only text" } })).data.error === "title_required");
  check("a name over 120 -> 400 too_long", (await P({ action: "create", section: "food", fields: { titleEn: "n".repeat(121) } })).data.error === "too_long");
  check("a text over 50000 -> 400 too_long", (await P({ action: "create", section: "food", fields: { titleFa: "نام", textFa: "ن".repeat(50001) } })).data.error === "too_long");
  check("a bad status -> 400", (await P({ action: "create", section: "food", fields: { titleEn: "x", status: "maybe" } })).status === 400);

  // create a place with a multi-line Markdown text
  const md = "**Kaleh-joosh**\n\nA soup of walnut and kashk.\n\n- served hot\n- with bread";
  const mk = await P({ action: "create", section: "food", fields: { titleFa: "  کله‌جوش ", titleEn: "Kaleh-joosh", textFa: "سوپ", textEn: `  ${md}\n\n\n\n`, status: "family", source: "  Grandma " } });
  const pid = mk.data.place?.id;
  check("create a place: trimmed, Markdown kept, status and source stored", mk.status === 200 && mk.data.place.titleFa === "کله‌جوش" && mk.data.place.textEn === md && mk.data.place.status === "family" && mk.data.place.source === "Grandma", JSON.stringify(mk.data).slice(0, 300));
  const v = await pview();
  check("the public view lists it without author_id", v.length === 1 && v[0].id === pid && !("author_id" in v[0]) && v[0].section === "food", JSON.stringify(v).slice(0, 200));
  const up = await P({ action: "update", id: pid, fields: { textEn: "Changed", status: null } });
  check("update text, clear the status", up.status === 200 && up.data.place.textEn === "Changed" && up.data.place.status === null && up.data.place.titleEn === "Kaleh-joosh");
  check("an update cannot leave the place without a name", (await P({ action: "update", id: pid, fields: { titleFa: "", titleEn: "" } })).data.error === "title_required");
  check("update of an unknown place -> 404", (await P({ action: "update", id: "66666666-6666-4666-8666-666666666666", fields: { titleEn: "x" } })).status === 404);

  // photos on a card written in the code
  const f1 = await upload("tourism");
  const onStatic = await S({ action: "create", section: "tourism", placeKey: "tourism/imamzadeh-yusuf", fields: { file: f1, width: 800, height: 600, captionFa: "نمای **اول**\n\n- الف\n- ب", captionEn: "Front", credit: "Al" } });
  check("a photo with a multi-line caption on a card from the code", onStatic.status === 200 && onStatic.data.photo.placeKey === "tourism/imamzadeh-yusuf" && onStatic.data.photo.shotId === null && onStatic.data.photo.captionFa.includes("\n- الف"), JSON.stringify(onStatic.data).slice(0, 300));
  const f2 = await upload("tourism");
  check("a card that does not exist in the section -> 400", (await S({ action: "create", section: "tourism", placeKey: "tourism/nope", fields: { file: f2, width: 10, height: 10, credit: "x" } })).status === 400);
  check("a card of another section -> 400", (await S({ action: "create", section: "tourism", placeKey: "history/imamzadeh-yusuf", fields: { file: f2, width: 10, height: 10, credit: "x" } })).status === 400);
  check("a malformed key -> 400", (await S({ action: "create", section: "tourism", placeKey: "Tourism/../x", fields: { file: f2, width: 10, height: 10, credit: "x" } })).status === 400);
  check("a box and a card together -> 400", (await S({ action: "create", section: "tourism", shotId: "yusuf", placeKey: "tourism/imamzadeh-yusuf", fields: { file: f2, width: 10, height: 10, credit: "x" } })).status === 400);
  // angles of the same card
  const a1 = await S({ action: "create", section: "tourism", groupId: onStatic.data.photo.id, fields: { file: f2, width: 800, height: 600 } });
  check("another angle joins the set on the same card with the same caption", a1.status === 200 && a1.data.photo.placeKey === "tourism/imamzadeh-yusuf" && a1.data.photo.groupId === onStatic.data.photo.id && a1.data.photo.captionEn === "Front");

  // photos on an admin-added place
  const f3 = await upload("food");
  const onPlace = await S({ action: "create", section: "food", placeKey: `p:${pid}`, fields: { file: f3, width: 800, height: 600, captionEn: "The soup", credit: "Grandma" } });
  check("a photo on a place an admin added", onPlace.status === 200 && onPlace.data.photo.placeKey === `p:${pid}`, JSON.stringify(onPlace.data).slice(0, 200));
  const f4 = await upload("tourism");
  check("a place of another section -> 400", (await S({ action: "create", section: "tourism", placeKey: `p:${pid}`, fields: { file: f4, width: 10, height: 10, credit: "x" } })).status === 400);
  check("an unknown place -> 400", (await S({ action: "create", section: "food", placeKey: "p:66666666-6666-4666-8666-666666666666", fields: { file: f3, width: 10, height: 10, credit: "x" } })).status === 400);
  const pv = await phview();
  check("the gallery view lists every photo separately, with place_key", pv.length === 3 && pv.filter((r) => r.place_key === "tourism/imamzadeh-yusuf").length === 2 && pv.filter((r) => r.place_key === `p:${pid}`).length === 1, JSON.stringify(pv.map((r) => [r.section, r.place_key])));

  // per-card cap (12)
  let last = null;
  let okCount = 0;
  for (let i = 0; i < 21; i++) {
    const f = await upload("tourism");
    last = await S({ action: "create", section: "tourism", placeKey: "tourism/imamzadeh-golileh", fields: { file: f, width: 10, height: 10, credit: "x" } });
    if (last.status === 200) okCount++;
  }
  check("more than 20 photos on one card -> 400 too_many_site_photos", okCount === 20 && last.status === 400 && last.data.error === "too_many_site_photos", JSON.stringify(last.data));

  // deleting a place deletes its photos (rows and files)
  const filesBefore = (await dump()).site_photos_files.length;
  const del = await P({ action: "delete", id: pid });
  const after = await phview(`&place_key=eq.p:${pid}`);
  check("deleting a place removes its photos and files", del.status === 200 && (await pview()).length === 0 && after.length === 0 && (await dump()).site_photos_files.length === filesBefore - 1, String((await dump()).site_photos_files.length));
  check("deleting again -> 404", (await P({ action: "delete", id: pid })).status === 404);
  check("photos on other cards stay", (await phview("&place_key=eq.tourism/imamzadeh-yusuf")).length === 2);
}

async function scenarioContact() {
  section("contact us: public form, email notification, admin requests");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const normal = await mkUser("plain");
  const R = (body, u = boss) => adm("/api/admin/requests", body, u);
  const send = (body, o = {}) => api("/api/contact", body, o);
  const good = { topic: "question", name: "  Reza  ", email: "reza@example.com", phone: "", message: "  Where can I stay in Soh?\n\n\n\nThanks  ", lang: "en", homepage: "" };
  smtpMail.length = 0; smtpState.failRcpt = false; smtpState.failAuth = false;
  const mails = sentMails;
  const rows = async () => (await dump()).contact_requests;

  check("a good request -> 200 ok", (await send(good)).status === 200);
  const r1 = (await rows())[0];
  check("it is stored trimmed, status new, emailed", r1?.name === "Reza" && r1.message === "Where can I stay in Soh?\n\nThanks" && r1.status === "new" && r1.emailed === true && r1.email_error === null && r1.phone === null && r1.user_id === null && typeof r1.ip_hash === "string", JSON.stringify(r1).slice(0, 300));
  const m = (await mails())[0];
  check("the notification mail goes to every configured address, with reply-to", (await mails()).length === 1 && m.to.join() === "owner@example.com,second@example.com" && m.replyTo === "reza@example.com" && m.subject === "[Soh Village] Question: Reza" && m.text.includes("Where can I stay in Soh?") && m.text.includes("Name: Reza") && m.from.includes("Soh Village"), JSON.stringify(m).slice(0, 400));

  // validation
  const bad = async (over, code) => { const r = await send({ ...good, ...over }); return r.status === 400 && r.data.error === code; };
  check("no name -> request_name_required", await bad({ name: "  " }, "request_name_required"));
  check("no email and no phone -> request_contact_required", await bad({ email: "", phone: "" }, "request_contact_required"));
  check("a bad email -> bad_email", await bad({ email: "not-an-email" }, "bad_email"));
  check("an email with a header-injection newline -> bad_email", await bad({ email: "a@example.com\nbcc: x@example.com" }, "bad_email"));
  check("a bad phone -> bad_request_phone", await bad({ email: "", phone: "12ab" }, "bad_request_phone"));
  check("an empty message -> request_message_required", await bad({ message: "   " }, "request_message_required"));
  check("a message over 10000 -> too_long", await bad({ message: "x".repeat(10001) }, "too_long"));
  check("an unknown topic -> bad_fields", await bad({ topic: "spam" }, "bad_fields"));
  check("a name over 80 -> too_long", await bad({ name: "n".repeat(81) }, "too_long"));
  check("nothing invalid was stored or mailed", (await rows()).length === 1 && (await mails()).length === 1);

  // phone only, Persian digits, Persian page
  const ph = await send({ ...good, name: "علی", email: "", phone: "۰۹۱۲ ۱۲۳ ۴۵۶۷", message: "سلام", lang: "fa", topic: "share" });
  const r2 = (await rows()).find((r) => r.name === "علی");
  check("phone only with Persian digits is accepted and normalised", ph.status === 200 && r2.phone === "09121234567" && r2.email === null && r2.lang === "fa", JSON.stringify(r2));
  check("a mail without a reply-to when there is no email", (await mails()).at(-1).replyTo === undefined);

  // honeypot
  const before = (await rows()).length;
  const hp = await send({ ...good, homepage: "http://spam.example" });
  check("a filled honeypot answers ok but stores and mails nothing", hp.status === 200 && (await rows()).length === before && (await mails()).length === 2);

  // a logged-in sender is attached; a bad token is ignored
  const withUser = await send({ ...good, name: "Logged" }, { token: normal.token });
  check("a logged-in sender is recorded", withUser.status === 200 && (await rows()).find((r) => r.name === "Logged")?.user_id === normal.id);
  const badTok = await send({ ...good, name: "BadToken" }, { token: "garbage-token" });
  check("an invalid token is ignored (still sent, no user)", badTok.status === 200 && (await rows()).find((r) => r.name === "BadToken")?.user_id === null);

  // the mail service failing never fails the visitor; the admin can retry
  await failMail(true);
  const fl = await send({ ...good, name: "MailDown" });
  const rf = (await rows()).find((r) => r.name === "MailDown");
  check("a mail failure still saves the request and answers ok, with the reason recorded", fl.status === 200 && rf.emailed === false && (MAILMODE === "smtp" ? rf.email_error === "smtp_EENVELOPE" : rf.email_error === "http_500"), JSON.stringify(rf));
  const stillDown = await R({ action: "resend", id: rf.id });
  check("resend while the mail service is down -> 502 mail_failed", stillDown.status === 502 && stillDown.data.error === "mail_failed");
  await failMail(false);
  const retry = await R({ action: "resend", id: rf.id });
  check("resend after it recovers marks it emailed", retry.status === 200 && retry.data.request.emailed === true && retry.data.request.emailError === null && (await mails()).at(-1).subject.includes("MailDown"), JSON.stringify(retry.data).slice(0, 200));

  if (MAILMODE === "smtp") {
    smtpState.failAuth = true;
    await send({ ...good, name: "BadAuth" });
    const ba = (await rows()).find((r) => r.name === "BadAuth");
    check("wrong SMTP credentials are recorded as smtp_EAUTH (request still saved)", ba?.emailed === false && ba.email_error === "smtp_EAUTH", JSON.stringify(ba));
    smtpState.failAuth = false;
  }

  // admin
  check("non-admin -> 403", (await R({ action: "list" }, normal)).status === 403);
  check("no login -> 401", (await api("/api/admin/requests", { action: "list" })).status === 401);
  const list = await R({ action: "list", status: "new" });
  check("list shows new requests, newest first, with private fields", list.status === 200 && list.data.total === (await rows()).length && list.data.requests[0].name === (MAILMODE === "smtp" ? "BadAuth" : "MailDown") && list.data.requests.every((x) => x.status === "new") && list.data.requests.some((x) => x.email === "reza@example.com"), JSON.stringify(list.data).slice(0, 300));
  const q = await R({ action: "list", q: "سلام" });
  check("search finds the message text", q.data.requests.length === 1 && q.data.requests[0].name === "علی", JSON.stringify(q.data.requests?.map((x) => x.name)));
  const q2 = await R({ action: "list", q: "09121234567" });
  check("search finds a phone number", q2.data.requests.length === 1 && q2.data.requests[0].name === "علی");
  check("a bad status filter -> 400", (await R({ action: "list", status: "nope" })).status === 400);
  const id = list.data.requests.find((x) => x.name === "Reza").id;
  const st = await R({ action: "set_status", id, status: "read" });
  check("set_status read", st.status === 200 && st.data.request.status === "read");
  check("the read filter shows it, the new filter no longer does", (await R({ action: "list", status: "read" })).data.requests.length === 1 && !(await R({ action: "list", status: "new" })).data.requests.some((x) => x.id === id));
  check("a bad status -> 400", (await R({ action: "set_status", id, status: "closed" })).status === 400);
  const nt = await R({ action: "set_note", id, note: "  Called him back  " });
  check("set_note trims and stores the note", nt.status === 200 && nt.data.request.note === "Called him back");
  check("a note over 500 -> 400 too_long", (await R({ action: "set_note", id, note: "n".repeat(501) })).data.error === "too_long");
  check("an empty note clears it", (await R({ action: "set_note", id, note: "" })).data.request.note === null);
  const ov = await R({ action: "set_status", id, status: "done" });
  const o = await adm("/api/admin/overview", {}, boss);
  check("the overview counts requests by status", ov.status === 200 && o.data.counts.requests.done === 1 && o.data.counts.requests.read === 0 && o.data.counts.requests.new === (await rows()).length - 1, JSON.stringify(o.data.counts.requests));
  check("unknown id -> 404", (await R({ action: "set_status", id: "66666666-6666-4666-8666-666666666666", status: "read" })).status === 404);
  const del = await R({ action: "delete", id });
  check("delete removes it for good", del.status === 200 && !(await rows()).some((r) => r.id === id) && (await R({ action: "delete", id })).status === 404);

  // the table is private
  check("contact_requests is not readable with the public key", (await fetch(`${MOCK}/rest/v1/contact_requests?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } })).status === 401);

  // not configured mail: saved, marked not emailed with a reason
  // (the app under test has the mail settings, so this is checked through the retry path of a request saved while the service answers 401)
  // rate limit: 10 per hour per IP
  await clearRate();
  const ip = "198.51.100.77";
  let limited = 0;
  for (let i = 0; i < 12; i++) if ((await send({ ...good, name: `Burst${i}` }, { ip })).status === 429) limited++;
  check("more than 10 requests an hour from one IP -> 429 rate_limited", limited === 2, String(limited));

  // refused input is not counted: 12 typing mistakes (more than the IP and the user limit) leave both budgets free
  await clearRate();
  const typo = { ip: "198.51.100.78", token: normal.token };
  const refused = [];
  for (let i = 0; i < 12; i++) refused.push((await send({ ...good, email: "not-an-email" }, typo)).status);
  const fixed = await send({ ...good, name: "Fixed" }, typo);
  check("after many refused sends the corrected one -> 200", refused.every((s) => s === 400) && fixed.status === 200, `${refused.join()} then ${fixed.status}`);
}

async function scenarioForum() {
  section("forum: everyone reads, members write and vote, admins moderate");
  await mock("reset");
  const boss = await mkUser("boss", { role: "admin" });
  const ann = await mkUser("ann");
  const bob = await mkUser("bob");
  const hidden = await mkUser("hid");
  await mock("set-profile?" + qs({ email: hidden.email, field: "show_on_ads", value: "false" }));
  const F = (body, u, o = {}) => api("/api/forum", body, { token: u?.token, ...o });
  const V = (body, u) => api("/api/forum/vote", body, { token: u?.token });
  const A = (body, u = boss) => adm("/api/admin/forum", body, u);
  const threads = async (q = "") => (await (await anonView("public_forum_threads", q)).json());
  const comments = async (q = "") => (await (await anonView("public_forum_comments", q)).json());
  const good = { action: "thread_create", category: "question", title: "  Where is the bath?  ", body: "  I **cannot** find it.\n\n\n\nHelp  " };

  // starting a thread: members only
  check("no login -> 401", (await F(good)).status === 401);
  const bad = async (over, code) => { const r = await F({ ...good, ...over }, ann); return r.status === 400 && r.data.error === code; };
  check("a bad category -> bad_category", await bad({ category: "spam" }, "bad_category"));
  check("no title -> forum_title_required", await bad({ title: "  " }, "forum_title_required"));
  check("no body -> forum_body_required", await bad({ body: "" }, "forum_body_required"));
  check("a title over 150 -> too_long", await bad({ title: "t".repeat(151) }, "too_long"));
  check("a body over 50000 -> too_long", await bad({ body: "b".repeat(50001) }, "too_long"));
  const t1 = await F(good, ann);
  check("a member starts a thread", t1.status === 200 && UUID_RE.test(t1.data.id), JSON.stringify(t1.data));
  const view1 = await threads("&id=eq." + t1.data.id);
  check("everyone (no login) sees it, trimmed, with the author's first name and zero counts, and no author id", view1.length === 1 && view1[0].title === "Where is the bath?" && view1[0].body === "I **cannot** find it.\n\nHelp" && view1[0].author_name === "Firstann" && view1[0].up === 0 && view1[0].down === 0 && view1[0].comments === 0 && !("author_id" in view1[0]), JSON.stringify(view1[0]));
  const th = await F({ ...good, title: "From a hidden name" }, hidden);
  check("a member who hides their name on ads is shown without one", (await threads("&id=eq." + th.data.id))[0].author_name === null);
  check("the base tables are not readable with the public key", (await Promise.all(["forum_threads", "forum_comments", "forum_votes"].map(async (t) => (await fetch(`${MOCK}/rest/v1/${t}?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } })).status))).every((x) => x === 401));

  // comments
  check("a comment without a login -> 401", (await F({ action: "comment_create", threadId: t1.data.id, body: "hi" })).status === 401);
  check("a comment on an unknown thread -> 404", (await F({ action: "comment_create", threadId: "66666666-6666-4666-8666-666666666666", body: "hi" }, bob)).status === 404);
  check("an empty comment -> forum_body_required", (await F({ action: "comment_create", threadId: t1.data.id, body: "  " }, bob)).data.error === "forum_body_required");
  check("a comment over 10000 -> too_long", (await F({ action: "comment_create", threadId: t1.data.id, body: "c".repeat(10001) }, bob)).data.error === "too_long");
  const t2 = await F({ ...good, title: "Second thread" }, bob);
  const c1 = await F({ action: "comment_create", threadId: t1.data.id, body: "  Try the upper village.  " }, bob);
  check("a member comments", c1.status === 200 && UUID_RE.test(c1.data.id));
  const cv = await comments("&thread_id=eq." + t1.data.id);
  check("everyone sees the comment with its author's first name, and the thread counts it", cv.length === 1 && cv[0].body === "Try the upper village." && cv[0].author_name === "Firstbob" && !("author_id" in cv[0]) && (await threads("&id=eq." + t1.data.id))[0].comments === 1, JSON.stringify(cv));
  const latest = await threads("&order=pinned.desc,last_activity_at.desc");
  check("a comment moves its thread to the top of the latest list", latest[0].id === t1.data.id && latest.some((x) => x.id === t2.data.id), JSON.stringify(latest.map((x) => x.title)));

  // votes
  check("a vote without a login -> 401", (await V({ action: "vote", target: "thread", id: t1.data.id, value: 1 })).status === 401);
  check("a bad vote value -> 400 bad_vote", (await V({ action: "vote", target: "thread", id: t1.data.id, value: 5 }, ann)).data.error === "bad_vote");
  check("a vote on an unknown thread -> 404", (await V({ action: "vote", target: "thread", id: "66666666-6666-4666-8666-666666666666", value: 1 }, ann)).status === 404);
  const up = await V({ action: "vote", target: "thread", id: t1.data.id, value: 1 }, bob);
  check("a member likes a thread", up.status === 200 && up.data.up === 1 && up.data.down === 0 && up.data.myVote === 1, JSON.stringify(up.data));
  const again = await V({ action: "vote", target: "thread", id: t1.data.id, value: 1 }, bob);
  check("the same like twice does not count twice", again.data.up === 1);
  const sw = await V({ action: "vote", target: "thread", id: t1.data.id, value: -1 }, bob);
  check("switching to a dislike replaces the like", sw.data.up === 0 && sw.data.down === 1 && sw.data.myVote === -1);
  await V({ action: "vote", target: "thread", id: t1.data.id, value: 1 }, ann);
  const both = (await threads("&id=eq." + t1.data.id))[0];
  check("two members: counts and score in the public view", both.up === 1 && both.down === 1 && both.score === 0);
  const clr = await V({ action: "vote", target: "thread", id: t1.data.id, value: 0 }, bob);
  check("value 0 clears the vote", clr.data.down === 0 && clr.data.up === 1 && clr.data.myVote === 0);
  const cvote = await V({ action: "vote", target: "comment", id: c1.data.id, value: 1 }, ann);
  check("a member likes a comment", cvote.status === 200 && cvote.data.up === 1 && (await comments("&id=eq." + c1.data.id))[0].up === 1);
  const mv = await V({ action: "my_votes", threadIds: [t1.data.id, t2.data.id], commentIds: [c1.data.id] }, ann);
  check("my_votes returns only my own votes", mv.status === 200 && mv.data.votes[t1.data.id] === 1 && mv.data.votes[c1.data.id] === 1 && !(t2.data.id in mv.data.votes) && Object.keys((await V({ action: "my_votes", threadIds: [t1.data.id] }, bob)).data.votes).length === 0, JSON.stringify(mv.data));
  const mp = await V({ action: "my_posts", threadId: t1.data.id }, bob);
  check("my_posts lists my own comments, not the thread when it is not mine", mp.status === 200 && mp.data.thread === false && mp.data.comments.length === 1 && mp.data.comments[0] === c1.data.id && (await V({ action: "my_posts", threadId: t1.data.id }, ann)).data.thread === true, JSON.stringify(mp.data));
  check("my_posts without a login -> 401", (await V({ action: "my_posts", threadId: t1.data.id })).status === 401);
  check("my_votes without a login -> 401", (await V({ action: "my_votes", threadIds: [t1.data.id] })).status === 401);
  const top = await threads("&order=score.desc,last_activity_at.desc");
  check("the top list orders by score", top[0].id === t1.data.id);

  // two fast clicks with different values leave exactly one stored vote (an atomic upsert, never none)
  const race = await Promise.all([V({ action: "vote", target: "thread", id: th.data.id, value: 1 }, bob), V({ action: "vote", target: "thread", id: th.data.id, value: -1 }, bob)]);
  const stored = (await dump()).forum_votes.filter((v) => v.user_id === bob.id && v.target_id === th.data.id);
  check("two fast votes of one member end with exactly one stored vote", race.every((r) => r.status === 200) && stored.length === 1 && [1, -1].includes(stored[0].value), JSON.stringify(stored));

  // deleting your own
  check("someone else cannot delete my thread -> 404", (await F({ action: "delete", target: "thread", id: t1.data.id }, bob)).status === 404 && (await threads("&id=eq." + t1.data.id)).length === 1);
  check("an author deletes their own comment (hidden)", (await F({ action: "delete", target: "comment", id: c1.data.id }, bob)).status === 200 && (await comments("&thread_id=eq." + t1.data.id)).length === 0 && (await threads("&id=eq." + t1.data.id))[0].comments === 0);
  check("an author deletes their own thread (hidden)", (await F({ action: "delete", target: "thread", id: t2.data.id }, bob)).status === 200 && (await threads("&id=eq." + t2.data.id)).length === 0);
  check("a vote on a hidden thread -> 404", (await V({ action: "vote", target: "thread", id: t2.data.id, value: 1 }, ann)).status === 404);

  // admin
  check("non-admin -> 403", (await A({ action: "list" }, ann)).status === 403);
  const al = await A({ action: "list", status: "removed" });
  check("admin sees removed threads with the author's full name", al.status === 200 && al.data.threads.length === 1 && al.data.threads[0].id === t2.data.id && al.data.threads[0].authorName === "Firstbob Familybob", JSON.stringify(al.data).slice(0, 250));
  const all = await A({ action: "list", status: "all" });
  check("admin list shows comment counts (removed ones included)", all.data.threads.find((x) => x.id === t1.data.id).comments === 1 && all.data.total === 3, JSON.stringify(all.data.threads.map((x) => [x.title, x.comments])));
  check("a bad status filter -> 400", (await A({ action: "list", status: "x" })).status === 400);
  check("admin search finds a thread", (await A({ action: "list", q: "hidden name" })).data.threads.length === 1);
  const rs = await A({ action: "set_thread", id: t2.data.id, fields: { status: "open" } });
  check("admin restores a removed thread", rs.status === 200 && rs.data.thread.status === "open" && (await threads("&id=eq." + t2.data.id)).length === 1);
  const pin = await A({ action: "set_thread", id: t2.data.id, fields: { pinned: true } });
  const pinned = await threads("&order=pinned.desc,last_activity_at.desc");
  check("a pinned thread is listed first", pin.status === 200 && pinned[0].id === t2.data.id && pinned[0].pinned === true);
  await A({ action: "set_thread", id: t1.data.id, fields: { locked: true } });
  check("a locked thread refuses comments but still takes votes", (await F({ action: "comment_create", threadId: t1.data.id, body: "late" }, bob)).data.error === "thread_locked" && (await V({ action: "vote", target: "thread", id: t1.data.id, value: -1 }, bob)).status === 200);
  check("set_thread with nothing to change -> 400", (await A({ action: "set_thread", id: t1.data.id, fields: {} })).status === 400);
  check("set_thread with a bad flag -> 400", (await A({ action: "set_thread", id: t1.data.id, fields: { pinned: "yes" } })).status === 400);
  const lc = await A({ action: "list_comments", threadId: t1.data.id });
  check("admin lists every comment, removed included", lc.status === 200 && lc.data.comments.length === 1 && lc.data.comments[0].status === "removed" && lc.data.comments[0].authorName === "Firstbob Familybob");
  const rc = await A({ action: "set_comment", id: c1.data.id, status: "ok" });
  check("admin restores a comment", rc.status === 200 && (await comments("&thread_id=eq." + t1.data.id)).length === 1);
  check("a comment status must be ok or removed -> 400", (await A({ action: "set_comment", id: c1.data.id, status: "gone" })).status === 400);
  const votesBefore = (await dump()).forum_votes.length;
  check("admin deletes a comment for good (its votes too)", (await A({ action: "delete_comment", id: c1.data.id })).status === 200 && (await dump()).forum_comments.length === 0 && (await dump()).forum_votes.length < votesBefore);
  await F({ action: "comment_create", threadId: t1.data.id, body: "unlock first" }, bob).catch(() => null);
  await A({ action: "set_thread", id: t1.data.id, fields: { locked: false } });
  const c2 = await F({ action: "comment_create", threadId: t1.data.id, body: "another" }, ann);
  await V({ action: "vote", target: "comment", id: c2.data.id, value: -1 }, bob);
  check("admin deletes a thread for good: comments and votes go too", (await A({ action: "delete_thread", id: t1.data.id })).status === 200 && (await dump()).forum_comments.length === 0 && (await dump()).forum_votes.filter((v) => v.target_id === t1.data.id || v.target_id === c2.data.id).length === 0);
  check("delete again -> 404", (await A({ action: "delete_thread", id: t1.data.id })).status === 404);

  // a conversation holds at most 300 comments
  const capT = await F({ ...good, title: "Cap thread" }, ann);
  await svcRest("forum_comments", { method: "POST", body: JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ thread_id: capT.data.id, author_id: ann.id, body: `c${i}` }))) });
  const full = await F({ action: "comment_create", threadId: capT.data.id, body: "one too many" }, bob);
  check("the 301st comment -> 400 thread_full", full.status === 400 && full.data.error === "thread_full", JSON.stringify(full.data));
  check("admin comment counts are exact beyond a thousand rows too", (await A({ action: "list", q: "Cap thread" })).data.threads[0].comments === 300);

  // limits: 10 threads a day, 20 posts an hour
  const flood = await mkUser("flood");
  let made = 0, last = null;
  for (let i = 0; i < 11; i++) { last = await F({ ...good, title: `Flood ${i}` }, flood); if (last.status === 200) made++; }
  check("more than 10 threads a day -> 400 too_many_threads", made === 10 && last.status === 400 && last.data.error === "too_many_threads", JSON.stringify(last.data));
  const fid = (await threads("&title=eq.Flood%200"))[0].id;
  let limited = 0;
  for (let i = 0; i < 12; i++) if ((await F({ action: "comment_create", threadId: fid, body: `c${i}` }, flood)).status === 429) limited++;
  check("more than 20 posts an hour per member -> 429", limited >= 1, String(limited));
}

async function scenarioApiKey() {
  section("static admin API key");
  const KEY = ENV.ADMIN_API_KEY;
  const ov = await api("/api/admin/overview", {}, { token: KEY });
  check("key: overview 200", ov.status === 200 && ov.data.ok === true, JSON.stringify(ov));
  check("wrong key: 401", (await api("/api/admin/overview", {}, { token: KEY + "x" })).status === 401);
  check("no token: 401", (await api("/api/admin/overview", {})).status === 401);
  const mk = await api("/api/admin/posts", { action: "create", fields: { kind: "blog", titleFa: "نوشته با کلید", titleEn: "Key post", bodyFa: "متن", bodyEn: "Body", published: false } }, { token: KEY });
  check("key: create draft post 200", mk.status === 200 && mk.data.post && mk.data.post.published === false && mk.data.post.authorId === null, JSON.stringify(mk));
  if (mk.data.post) {
    const pub = await api("/api/admin/posts", { action: "update", id: mk.data.post.id, fields: { published: true } }, { token: KEY });
    check("key: publish post", pub.status === 200 && pub.data.post.published === true, JSON.stringify(pub));
    const del = await api("/api/admin/posts", { action: "delete", id: mk.data.post.id }, { token: KEY });
    check("key: delete post", del.status === 200, JSON.stringify(del));
  }
  check("key: listings list 200", (await api("/api/admin/listings", { action: "list" }, { token: KEY })).status === 200);
  check("key: users list 200", (await api("/api/admin/users", { action: "list" }, { token: KEY })).status === 200);
}

async function main() {
  await new Promise((r) => smtpServer.listen(SMTP_PORT, "127.0.0.1", r));
  const m = start("node", ["scripts/mock-supabase.mjs"], { MOCK_PORT: String(MOCK_PORT) }, "mock");
  await waitFor(`${MOCK}/__health`, 10000, m);
  console.log("mock up");
  const dev = start("npx", ["next", "dev", "-p", String(DEV_PORT)], ENV, "next-dev", makeClone("admin"));
  try {
    await waitFor(`${APP}/fa`, 180000, dev);
    console.log("next dev up");
    await scenarioAccess();
    await scenarioRole();
    await scenarioListings();
    await scenarioPosts();
    await scenarioCovers();
    await scenarioTextImages();
    await scenarioPlayground();
    await scenarioAdPhotos();
    await scenarioSitePhotos();
    await scenarioRemoveAvatar();
    await scenarioSitePlaces();
    await scenarioContact();
    await scenarioForum();
    await scenarioUsers();
    await scenarioRate();
    await scenarioApiKey();
    const log = dev.getLog();
    check("dev server log: no unhandled server errors", !/⨯|Unhandled|TypeError|ReferenceError/.test(log), log.split("\n").filter((l) => /⨯|Unhandled|TypeError|ReferenceError/.test(l)).slice(0, 4).join(" | "));
    check("dev server log: no token, phone or email printed", !/tok-[a-z]/.test(log) && !/0912\d{7}/.test(log) && !/@example\.com/.test(log));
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
  smtpServer.close();
  killAll();
}
console.log(`\n=== ${passed} passed, ${failures.length} failed ===`);
for (const f of failures) console.log(`- ${f.name}: ${f.detail}`);
process.exit(code || (failures.length ? 1 : 0));
