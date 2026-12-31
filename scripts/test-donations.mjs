// Run "node scripts/test-donations.mjs". Only disposable Next.js copies and a loopback mock are used.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const host = "127.0.0.1";
const mock = "http://127.0.0.1:54389";
const coordinator = "maryam.demo@example.com";
const token = "tok-" + coordinator;
const servers = [];
const copies = [];
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), NEXT_TELEMETRY_DISABLED: "1" };
const base = {
  NEXT_PUBLIC_SUPABASE_URL: mock, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "svc-key", IP_HASH_SALT: randomUUID(), CRON_SECRET: randomUUID(),
  SOH_DONATION_COORDINATOR_ID: "fc35b1b1-87b3-411e-8fb6-3614eb418f19",
};

async function start(cwd, args, vars, url, readyStatus) {
  const proc = spawn(process.execPath, args, { cwd, env: { ...env, ...vars }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  servers.push(proc);
  let log = "";
  for (const stream of [proc.stdout, proc.stderr]) stream.on("data", (chunk) => { log += chunk; });
  for (let i = 0; i < 160; i++) {
    await sleep(250);
    if (proc.exitCode !== null) break;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      await r.body?.cancel();
      if (r.status === readyStatus && proc.exitCode === null) return () => log;
    } catch { /* still starting */ }
  }
  throw new Error("Server did not start: " + log.slice(-1500));
}
function cleanup() {
  for (const p of servers) {
    try { process.kill(-p.pid, "SIGTERM"); } catch { /* already stopped */ }
  }
  for (const dir of copies) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
process.on("SIGINT", () => { cleanup(); process.exit(130); });
process.on("SIGTERM", () => { cleanup(); process.exit(143); });

let ipNum = 0;
async function app(port, vars) {
  const dir = mkdtempSync(join(tmpdir(), "soh-donations-"));
  copies.push(dir);
  // Explicit whitelist excludes every .env file, including untracked local credentials.
  for (const name of ["src", "content", "public", "node_modules", "package.json", "package-lock.json", "tsconfig.json", "next.config.ts"]) {
    execFileSync("cp", [process.platform === "darwin" ? "-Rc" : "-R", join(root, name), join(dir, name)]);
  }
  const url = "http://" + host + ":" + port + "/api/donations";
  const logs = await start(dir, ["node_modules/next/dist/bin/next", "dev", "-H", host, "-p", String(port)], { ...base, ...vars }, url, 405);
  const post = async (path, body, { auth, ip, country, status = 200, error } = {}) => {
    const headers = { "Content-Type": "application/json", "x-forwarded-for": ip ?? "10.20.0." + ++ipNum };
    if (auth) headers.Authorization = "Bearer " + auth;
    if (country) headers["x-vercel-ip-country"] = country;
    const r = await fetch(url + path, { method: "POST", headers, body: JSON.stringify(body) });
    assert.match(r.headers.get("content-type") ?? "", /application\/json/, path + " returned " + r.status + ": " + logs().slice(-1000));
    const data = await r.json();
    assert.equal(r.status, status, path + " expected " + status + ", got " + r.status + ": " + JSON.stringify(data));
    assert.match(r.headers.get("cache-control") ?? "", /no-store/);
    if (status === 404) assert.match(r.headers.get("cache-control") ?? "", /\bprivate\b/);
    if (error) assert.deepEqual(data, { error });
    return data;
  };
  return {
    create: (body, opts) => post("", body, opts),
    manage: (body, opts) => post("/manage", body, { auth: token, ...opts }),
    report: (opts) => post("/report", {}, { auth: "tok-reader@example.com", ...opts }),
    inbox: (body, opts) => post("/notifications", body, { auth: "tok-member@example.com", ...opts }),
    dispatch: (opts) => post("/dispatch", {}, opts),
    logs,
  };
}

const admin = async (path) => (await fetch(mock + "/__admin/" + path)).json();
const rows = async () => (await admin("dump")).donation_pledges;
const pledge = (fields = {}) => ({
  id: randomUUID(), cause: "families", amountToman: "۱۲۳٬۴۵۶", phone: "+۹۸ ۹۱۲ ۰۰۰ ۰۰۰۱", inIran: true, ...fields,
});
const list = { action: "list", status: "pledged" };
const outside = { status: 403, error: "iran_only" };
const conflict = { status: 409, error: "conflict" };
const invalid = { status: 400, error: "bad_fields" };
const insufficient = { status: 409, error: "insufficient_funds" };

async function alerts({ inbox, create, manage, dispatch }) {
  console.log("Private notifications and consent to text messages");
  await admin("reset");
  await admin("mkuser?email=" + coordinator);
  const member = await admin("mkuser?email=member@example.com");
  const auth = "tok-member@example.com";
  const account = (opts) => inbox({ action: "list" }, opts);
  const settings = (fields) => inbox({ action: "preferences", ...fields });
  const challenge = { action: "requestCode", phone: "09120007891" };
  const verify = (code, opts) => inbox({ action: "verifyCode", code }, opts);
  const texts = async () => (await admin("dump")).donation_notifications.filter((r) => r.user_id === member.id);
  await account({ auth: null, status: 401, error: "unauthorized" });
  const start = await account();
  assert.deepEqual(start.notifications, []);
  assert.equal(start.smsEnabled, false);
  assert.equal(start.maskedPhone, null);
  assert.equal(start.causeUpdates, true);
  assert.equal(start.smsAvailable, true);
  await inbox({ action: "preferences", smsEnabled: true }, invalid);
  await inbox(challenge, { ...outside, country: "DE" });
  await inbox({ ...challenge, phone: "02000000000" }, { status: 400 });
  await settings({ causeUpdates: false });
  const { demoCode } = await inbox(challenge);
  assert.match(demoCode, /^\d{6}$/);
  const [row] = (await admin("dump")).donation_sms_verifications;
  assert.match(row.code_hash, /^[a-f0-9]{64}$/);
  assert.equal((await account()).smsEnabled, false);
  await inbox(challenge, { status: 429 });
  await verify(demoCode, { auth: "tok-other@example.com", status: 400 });
  await verify(demoCode);
  await verify(demoCode, { status: 400 });
  await inbox(challenge, { auth: "tok-other@example.com", status: 429 });
  const after = await account();
  assert.equal(after.causeUpdates, false);
  assert.equal(after.smsEnabled, true);
  assert.ok(after.maskedPhone && !JSON.stringify(after).includes(challenge.phone));
  assert.deepEqual((await admin("dump")).donation_sms_verifications, []);

  console.log("One inbox per account, one alert per event and cause");
  const resolve = (id) => manage({ action: "resolve", id, status: "received", confirmed: true });
  const first = pledge();
  await create(first, { auth });
  await create(first, { auth });
  assert.deepEqual((await account()).notifications, []);
  const coordinatorInbox = await account({ auth: token });
  assert.equal(coordinatorInbox.notifications.length, 1);
  assert.equal(coordinatorInbox.notifications[0].kind, "pledge");
  await resolve(first.id);
  const [notice] = (await account()).notifications;
  assert.equal(notice.kind, "receipt");
  assert.equal(notice.read, false);
  assert.equal(notice.amountToman, 123456);
  assert.equal(notice.cause, "families");
  assert.ok(notice.reference);
  assert.deepEqual(Object.keys(notice).sort(), ["amountToman", "cause", "createdAt", "id", "kind", "purpose", "read", "reference"]);
  assert.equal((await texts())[0].sms_status, "queued");
  await inbox({ action: "read" });
  assert.equal((await account()).notifications[0].read, true);
  assert.equal((await account({ auth: token })).notifications[0].read, false);
  assert.deepEqual((await account({ auth: "tok-other@example.com" })).notifications, []);

  const food = { action: "distribute", confirmed: true, cause: "families", amountToman: "1", purpose: "food" };
  await manage({ ...food, id: randomUUID() });
  assert.equal((await account()).notifications.length, 1); // cause alerts disabled
  await settings({ causeUpdates: true });
  await resolve((await create(pledge(), { auth })).id);
  await resolve((await create(pledge({ cause: "village" }))).id);
  await manage({ ...food, id: randomUUID(), cause: "village", purpose: "repairs" });
  const distribution = { ...food, id: randomUUID() };
  await manage(distribution);
  await manage(distribution);
  const items = (await account()).notifications;
  assert.deepEqual(items.map((n) => n.kind), ["distribution", "receipt", "receipt"]);
  assert.equal(items[0].purpose, "food");
  assert.equal(items[0].reference, null);
  assert.deepEqual((await texts()).map((r) => r.sms_status), ["queued", "queued", "queued"]);
  await dispatch({ auth: token, status: 401, error: "unauthorized" });
  await dispatch({ auth: base.CRON_SECRET, status: 503, error: "not_configured" });
  await settings({ causeUpdates: false });
  assert.deepEqual((await texts()).map((r) => r.sms_status), ["queued", "queued", "skipped"]);
  await settings({ smsEnabled: false });
  assert.equal((await account()).smsEnabled, false);
  assert.ok((await texts()).every((r) => r.sms_status === "skipped"));

  const other = { auth: "tok-other@example.com" };
  const attempt = await inbox({ ...challenge, phone: "09120007892" }, other);
  const wrong = attempt.demoCode === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) await verify(wrong, { ...other, status: 400, error: "bad_code" });
  await verify(attempt.demoCode, { ...other, status: 400, error: "bad_code" });
  assert.equal((await account(other)).smsEnabled, false);
}

async function transparency({ create, manage, report }, resolvedAt) {
  console.log("Members see only aggregate receipts and distributions, even from outside Iran");
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit" }).format(new Date(resolvedAt));
  await report({ auth: null, status: 401, error: "unauthorized" });
  const received = { month, cause: "families", purpose: "received", amountToman: 123456 };
  assert.deepEqual(await report({ country: "DE" }), { ok: true, entries: [received] });
  for (const fn of ["record_soh_distribution", "soh_donation_report"]) {
    const r = await fetch(mock + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: "anon-key" }, body: "{}" });
    assert.equal(r.status, 401);
  }
  const food = { action: "distribute", confirmed: true, id: randomUUID(), cause: "families", purpose: "food", amountToman: "۱۱٬۰۰۰" };
  const water = { ...food, id: randomUUID(), cause: "village", purpose: "water", amountToman: "500" };
  await manage(food, { auth: null, status: 401, error: "unauthorized" });
  await manage(food, { auth: "tok-admin@example.com", status: 403, error: "forbidden" });
  await manage(food, { ...outside, country: "DE" });
  await manage({ ...food, confirmed: false }, invalid);
  await manage({ ...food, purpose: "water" }, invalid);
  await manage({ ...food, purpose: "received" }, invalid);
  await manage({ ...food, amountToman: "0" }, { status: 400 });
  await manage(water, insufficient); // a closed village pledge and family funds cannot pay for water
  assert.deepEqual(await manage(food), { ok: true });
  await manage({ ...food, purpose: "health" }, conflict);
  await manage({ ...food, amountToman: "1" }, conflict);
  await manage({ ...food, id: randomUUID(), amountToman: "112457" }, insufficient);

  console.log("Totals aggregate multiple receipts and outlays by cause and purpose");
  for (const [cause, amountToman] of [["families", "544"], ["village", "500"]]) {
    const { id } = await create(pledge({ cause, amountToman }));
    if (cause === "village") await manage(water, insufficient); // still just a pledge
    assert.deepEqual(await manage({ action: "resolve", id, confirmed: true, status: "received" }), { ok: true });
  }
  const moreFood = { ...food, id: randomUUID(), amountToman: "20000" };
  await Promise.all([manage(moreFood), manage(moreFood)]);
  await manage({ ...food, id: randomUUID(), purpose: "health", amountToman: "93000" });
  await manage({ ...food, id: randomUUID(), amountToman: "1" }, insufficient);
  await manage(water);
  assert.deepEqual(await manage(food), { ok: true }); // replay even after the balance is exhausted
  const actual = (await admin("dump")).donation_distributions;
  assert.equal(actual.length, 4);
  assert.ok(actual.every((d) => d.recorded_by === base.SOH_DONATION_COORDINATOR_ID));
  assert.deepEqual(await report(), { ok: true, entries: [
    { month, cause: "families", purpose: "food", amountToman: 31000 },
    { month, cause: "families", purpose: "health", amountToman: 93000 },
    { month, cause: "families", purpose: "received", amountToman: 124000 },
    { month, cause: "village", purpose: "received", amountToman: 500 },
    { month, cause: "village", purpose: "water", amountToman: 500 },
  ] });
}

async function disabled() {
  console.log("Default off, even with demo mode, a coordinator and complete database settings");
  // Count reads as well as writes. Disabled routes must never even ask for a
  // token check, a rate event, a notification or a queue item.
  let requests = 0;
  const counter = createServer((_, res) => { requests++; res.writeHead(500).end(); });
  await new Promise((resolve, reject) => counter.once("error", reject).listen(0, host, resolve));
  try {
    const off = await app(3235, {
      NEXT_PUBLIC_SUPABASE_URL: "http://" + host + ":" + counter.address().port,
      SOH_DONATION_DEMO: "1",
    });
    const hidden = { status: 404, error: "not_found" };
    await off.create(pledge(), hidden);
    await off.manage(list, hidden);
    await off.report(hidden);
    await off.inbox({ action: "requestCode", phone: "09120000001" }, hidden);
    await off.dispatch({ ...hidden, auth: base.CRON_SECRET });
    // The same answer must come before validation, location checks and auth.
    const guest = { ...hidden, auth: null, country: "DE" };
    await off.create([], guest);
    await off.manage({}, guest);
    await off.report(guest);
    await off.inbox({}, guest);
    await off.dispatch(guest);
    assert.equal(requests, 0);
    console.log("Both languages hide donation links and reject direct page visits");
    for (const lang of ["fa", "en"]) {
      for (const page of ["contribute", "donate", "donate/manage", "donate/report", "donate/notifications"]) {
        const r = await fetch(`http://${host}:3235/${lang}/${page}`);
        const html = await r.text();
        assert.equal(r.status, page === "contribute" ? 200 : 404, lang + "/" + page);
        assert.doesNotMatch(html, /href="\/(?:en|fa)\/donate|class="dn-bell|Support Soh|همیاری با سُه/);
      }
    }
  } finally {
    counter.close();
  }
}

async function run() {
  await disabled();
  await start(root, ["scripts/mock-supabase.mjs"], { MOCK_PORT: "54389", MOCK_HOST: host }, mock + "/__health", 200);
  const who = await admin("mkuser?email=" + coordinator);
  assert.equal(who.id, base.SOH_DONATION_COORDINATOR_ID);
  await admin("mkprofile?role=admin&email=admin@example.com");
  const local = await app(3233, { SOH_DONATIONS_ENABLED: "1", SOH_DONATION_DEMO: "1" });
  const { create, manage, logs } = local;

  console.log("Input, consent and Iran eligibility");
  await create(pledge(), { ...outside, country: "DE" });
  await manage(list, { ...outside, country: "DE" });
  await create([], { status: 400, error: "bad_json" });
  for (const inIran of [false, "true", undefined]) await create(pledge({ inIran }), { status: 400, error: "iran_only" });
  for (const id of [null, "", "00000000-0000-0000-0000-000000000000"]) await create(pledge({ id }), invalid);
  for (const cause of ["other", null]) await create(pledge({ cause }), invalid);
  for (const amountToman of ["0", "-1", "1.25", "1,50", "۳٫۵", "10000000000", "1e4", 500, ""]) {
    await create(pledge({ amountToman }), { status: 400, error: "bad_amount" });
  }
  for (const phone of ["02100000000", "+12025550123", "0912", null]) await create(pledge({ phone }), { status: 400, error: "bad_phone" });
  assert.deepEqual(await rows(), []);

  console.log("No money recorded by the public form. Equivalent retries create one pledge.");
  const first = pledge();
  const receipt = { ok: true, id: first.id };
  assert.deepEqual(await create({ ...first, status: "received", resolved_by: who.id, donor_id: who.id, coordinator_id: randomUUID(), note: "ignore" }, { country: "IR" }), receipt);
  assert.deepEqual(await create({ ...first, amountToman: "123,456", phone: "09120000001" }), receipt);
  await create({ ...first, amountToman: "1" }, conflict);
  await create({ ...first, cause: "village" }, conflict);
  await create({ ...first, phone: "09120000002" }, conflict);
  await create(first, { auth: token, ...conflict });
  await create(pledge(), { auth: "invalid", status: 401, error: "unauthorized" });
  const [stored] = await rows();
  assert.ok(Date.parse(stored.created_at));
  assert.deepEqual(await rows(), [{
    id: first.id, cause: first.cause, phone: "09120000001", amount_toman: 123456, status: "pledged",
    created_at: stored.created_at, resolved_at: null, resolved_by: null, donor_id: null, coordinator_id: who.id,
  }]);
  const second = pledge({ cause: "village", amountToman: "9,999,999,999" });
  const member = await admin("mkuser?email=member@example.com");
  const signedIn = { auth: "tok-member@example.com" };
  const both = await Promise.all([create(second, signedIn), create(second, signedIn)]);
  for (const r of both) assert.deepEqual(r, { ok: true, id: second.id });
  assert.equal((await rows()).length, 2);
  assert.equal((await rows())[1].donor_id, member.id);
  assert.deepEqual(await local.report(), { ok: true, entries: [] });

  console.log("Private coordinator access and explicit confirmation");
  const resolve = { action: "resolve", id: first.id, status: "received", confirmed: true };
  for (const action of [list, resolve]) {
    await manage(action, { auth: null, status: 401, error: "unauthorized" });
    await manage(action, { auth: "tok-admin@example.com", status: 403, error: "forbidden" });
    await manage(action, { auth: "tok-other@example.com", status: 403, error: "forbidden" });
  }
  const anon = await fetch(mock + "/rest/v1/donation_pledges?select=*", { headers: { apikey: "anon-key" } });
  assert.equal(anon.status, 401);
  const page = await manage(list);
  assert.equal(page.hasMore, false);
  assert.deepEqual(page.pledges.map((p) => p.id), [second.id, first.id]);
  assert.deepEqual(page.pledges[1], {
    id: first.id, cause: first.cause, amountToman: 123456, phone: stored.phone,
    status: "pledged", createdAt: stored.created_at, resolvedAt: null,
  });
  await manage({ ...list, status: "all" }, invalid);
  await manage({ ...list, offset: -1 }, invalid);
  await manage({ ...resolve, confirmed: undefined }, invalid);
  await manage({ ...resolve, confirmed: "true" }, invalid);
  await manage({ ...resolve, status: "pledged" }, invalid);
  assert.deepEqual(await manage(resolve), { ok: true });
  await manage({ ...resolve, status: "closed" }, conflict);
  assert.deepEqual(await create(first), receipt);
  const received = await manage({ ...list, status: "received" });
  assert.equal(received.pledges.length, 1);
  assert.equal(received.pledges[0].id, first.id);
  assert.ok(Date.parse(received.pledges[0].resolvedAt));
  assert.equal(received.pledges[0].phone, ""); // no contact details after the handoff
  assert.equal((await rows())[0].resolved_by, who.id);
  assert.deepEqual(await manage({ ...resolve, id: second.id, status: "closed" }), { ok: true });
  await manage({ ...resolve, id: second.id }, conflict);
  assert.deepEqual((await manage(list)).pledges, []);
  assert.equal((await manage({ ...list, status: "closed" })).pledges[0].amountToman, 9999999999);
  await transparency(local, received.pledges[0].resolvedAt);

  console.log("Per-IP limit and pagination");
  const ids = [];
  for (let n = 1; n <= 26; n++) {
    const r = await create(pledge({ amountToman: String(n) }), n <= 10 ? { ip: "10.20.1.1" } : {});
    ids.unshift(r.id);
  }
  await create(pledge(), { ip: "10.20.1.1", status: 429, error: "rate_limited" });
  const p1 = await manage(list), p2 = await manage({ ...list, offset: 25 });
  assert.ok(p1.hasMore && !p2.hasMore);
  assert.equal(p1.pledges.length, 25);
  assert.deepEqual([...p1.pledges, ...p2.pledges].map((p) => p.id), ids);
  assert.doesNotMatch(logs(), /09120000001|tok-maryam|@example\.com/);

  console.log("Simulated hosting with missing or foreign network location");
  const hosted = await app(3234, { SOH_DONATIONS_ENABLED: "1", VERCEL: "1" });
  await hosted.create(pledge(), outside);
  await hosted.manage(list, outside);
  await hosted.create(pledge(), { ...outside, country: "US" });
  await hosted.create(pledge(), { country: "IR" });
  assert.deepEqual(await hosted.report({ country: "US" }), await local.report());
  const requestCode = { action: "requestCode", phone: "09120000001" };
  await hosted.inbox(requestCode, outside);
  await hosted.inbox(requestCode, { country: "IR", status: 503, error: "not_configured" });
  await alerts(local);
  assert.doesNotMatch(logs(), /09120007891|tok-member/);

  console.log("Private table in SQL migration");
  const sql = readFileSync(join(root, "database/migrations/022-donations.sql"), "utf8").replace(/--.*$/gm, "").replace(/\s+/g, " ");
  assert.match(sql, /alter table public\.donation_pledges enable row level security/i);
  assert.match(sql, /revoke [^;]*on (table )?public\.donation_pledges from [^;]*anon[^;]*authenticated/i);
  assert.match(sql, /alter table public\.donation_distributions enable row level security/i);
  assert.match(sql, /revoke [^;]*on (table )?public\.donation_distributions from [^;]*anon[^;]*authenticated/i);
  assert.doesNotMatch(sql, /create (or replace )?view [^;]*donation_|create policy [^;]*donation_/i);
  for (const fn of ["record_soh_distribution", "soh_donation_report"]) {
    assert.match(sql, new RegExp("revoke all on function public\\." + fn + "[^;]*from public, anon, authenticated", "i"));
    assert.match(sql, new RegExp("grant execute on function public\\." + fn + "[^;]*to service_role", "i"));
  }
  const notifications = readFileSync(join(root, "database/migrations/023-donation-notifications.sql"), "utf8").replace(/--.*$/gm, "").replace(/\s+/g, " ");
  for (const name of ["notification_settings", "donation_notifications", "donation_sms_verifications", "donation_sms_requests"]) {
    assert.match(notifications, new RegExp("alter table public\\." + name + " enable row level security", "i"));
    assert.match(notifications, new RegExp("revoke all on [^;]*public\\." + name + "[^;]*from public, anon, authenticated", "i"));
  }
  assert.deepEqual((await admin("dump")).resend_mail, []);
  console.log("All donation checks passed.");
}

try { await run(); } finally { cleanup(); }
