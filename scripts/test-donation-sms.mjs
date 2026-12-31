// node scripts/test-donation-sms.mjs — sandboxed modules, fake environment and
// mock transports only. This test cannot load any local .env or send an SMS.
import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const coordinator = crypto.randomUUID();
const phone = "09000000000";
const env = {
  VERCEL: "1", VERCEL_ENV: "production", SOH_SMS_ENABLED: "1", SOH_DONATIONS_ENABLED: "1",
  KAVENEGAR_API_KEY: "fake-provider-key", KAVENEGAR_CODE_TEMPLATE: "code", KAVENEGAR_ALERT_TEMPLATE: "notice",
  SOH_SMS_CODE_SECRET: "s".repeat(32), SOH_DONATION_COORDINATOR_ID: coordinator,
  NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid", SUPABASE_SERVICE_ROLE_KEY: "fake-db-key",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-anon-key", IP_HASH_SALT: "a".repeat(32),
  CRON_SECRET: "c".repeat(32),
};
const calls = [], jobs = [], rows = [], prefs = new Map();
let outcome = "ok", failRead = false, failSave = false;
let dbCalls = 0;
function request(options, onResponse) {
  const req = new EventEmitter();
  req.end = (body) => {
    calls.push({ options, body });
    if (outcome === "timeout") return req.emit("error", new Error("timeout"));
    const res = Object.assign(new EventEmitter(), {
      statusCode: outcome === "redirect" ? 302 : 200, setEncoding() {}, destroy() {},
    });
    onResponse(res);
    const response = { return: { status: outcome === "rejected" ? 400 : 200 }, entries: [{ messageid: 12 }] };
    res.emit("data", outcome === "garbled" ? "?" : JSON.stringify(response));
    res.emit("end");
  };
  return req;
}
async function mockDb(rawUrl, init) {
  dbCalls++;
  const url = new URL(rawUrl);
  assert.equal(url.origin, env.NEXT_PUBLIC_SUPABASE_URL);
  assert.equal(init.cache, "no-store");
  assert.equal(init.redirect, "error");
  const eq = (key) => url.searchParams.get(key)?.slice(3);
  if (url.pathname === "/rest/v1/notification_settings") {
    if (failRead) return new Response(null, { status: 502 });
    const p = prefs.get(eq("user_id"));
    return Response.json(p ? [p] : []);
  }
  assert.equal(url.pathname, "/rest/v1/donation_notifications");
  const filtered = rows.filter(r => r.sms_status === eq("sms_status") && (!eq("id") || eq("id") === r.id));
  if (init.method === "PATCH") {
    const patch = JSON.parse(init.body);
    if (failSave && patch.sms_status === "sent") return new Response(null, { status: 502 });
    filtered.forEach(row => Object.assign(row, patch));
    return Response.json(filtered);
  }
  return Response.json(filtered.slice(0, Number(url.searchParams.get("limit"))).map(r => ({ id: r.id })));
}

const modules = new Map([
  ["node:https", { request }], ["node:crypto", crypto], ["next/server", { after: job => jobs.push(job) }],
]);
function load(name) {
  if (modules.has(name)) return modules.get(name);
  assert.match(name, /^@\/[a-z/-]+$/);
  const source = readFileSync(new URL("../src/" + name.slice(2) + ".ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  modules.set(name, exports);
  runInNewContext(js, {
    exports, require: load, process: { env }, fetch: mockDb, Buffer, AbortSignal, URL, URLSearchParams, Response,
  });
  return exports;
}

const sms = load("@/lib/donation-sms");
const { POST } = load("@/app/api/donations/dispatch/route");
const dispatch = (secret = env.CRON_SECRET) => POST(new Request("https://example.invalid", {
  method: "POST", headers: { Authorization: "Bearer " + secret },
}));
for (const key of ["VERCEL", "VERCEL_ENV", "SOH_SMS_ENABLED", "KAVENEGAR_API_KEY", "KAVENEGAR_CODE_TEMPLATE",
  "KAVENEGAR_ALERT_TEMPLATE", "SOH_SMS_CODE_SECRET", "SOH_DONATION_COORDINATOR_ID", "SOH_DONATION_DEMO"]) {
  const old = env[key];
  env[key] = key === "SOH_DONATION_DEMO" ? "1" : "";
  assert.equal(sms.smsReady(), false, key);
  assert.equal(await sms.sendDonationCode(phone, "123456"), false);
  sms.scheduleDonationAlerts();
  env[key] = old;
}
assert.equal(await sms.sendDonationCode("+12025550123", "123456"), false);
assert.equal(await sms.sendDonationCode(phone, "12345"), false);
assert.equal((await dispatch("x".repeat(32))).status, 401);
assert.equal(calls.length + jobs.length, 0);
assert.equal(await sms.sendDonationCode(phone, "123456"), true);
const { options, body } = calls[0];
assert.equal(options.hostname, "api.kavenegar.com");
assert.equal(options.path, "/v1/fake-provider-key/verify/lookup.json");
assert.equal(options.method, "POST");
assert.equal(options.headers["Content-Type"], "application/x-www-form-urlencoded");
assert.ok(options.signal instanceof AbortSignal);
assert.deepEqual(Object.fromEntries(new URLSearchParams(body)), { receptor: phone, template: "code", token: "123456" });
for (outcome of ["redirect", "garbled", "rejected", "timeout"]) {
  const before = calls.length;
  assert.equal(await sms.sendDonationCode(phone, "123456"), false);
  assert.equal(calls.length, before + 1);
}
console.log("Production gates, private POST, single-use transport and code template passed.");

const date = (ms = 0) => new Date(Date.now() - ms).toISOString();
function enqueue(kind, changes = {}, preferences = {}) {
  const row = { id: crypto.randomUUID(), user_id: crypto.randomUUID(), kind, read_at: null,
    sms_status: "queued", created_at: date(), ...changes };
  rows.push(row);
  prefs.set(row.user_id, { phone, updated_at: date(5000), sms_enabled: true, cause_updates: true, ...preferences });
  return row;
}
calls.length = 0;
outcome = "ok";

// A task queued while donations were on must re-check the switch before
// reading the queue. Other production settings deliberately stay valid.
const { donationAvailability } = load("@/lib/donations-server");
const iran = new Headers({ "x-vercel-ip-country": "IR" });
assert.equal(donationAvailability(iran), "open");
const pending = enqueue("receipt");
for (const flag of [undefined, "0", "true", " 1 ", ""]) {
  env.SOH_DONATIONS_ENABLED = "1";
  sms.scheduleDonationAlerts();
  assert.equal(jobs.length, 1);
  const alreadyScheduled = jobs.pop();
  if (flag === undefined) delete env.SOH_DONATIONS_ENABLED;
  else env.SOH_DONATIONS_ENABLED = flag;
  assert.equal(donationAvailability(iran), "off");
  assert.equal(sms.smsReady(), false);
  assert.equal(await sms.sendDonationCode(phone, "123456"), false);
  sms.scheduleDonationAlerts();
  assert.equal(jobs.length, 0);
  await alreadyScheduled();
  assert.equal(await sms.dispatchDonationAlerts(), false);
  const hidden = await dispatch();
  assert.equal(hidden.status, 404);
  assert.deepEqual(await hidden.json(), { error: "not_found" });
  assert.match(hidden.headers.get("cache-control"), /\bprivate\b/);
  assert.match(hidden.headers.get("cache-control"), /\bno-store\b/);

  // The demo switch and local database cannot activate the feature alone.
  delete env.VERCEL;
  env.SOH_DONATION_DEMO = "1";
  env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54389";
  assert.equal(donationAvailability(iran), "off");
  assert.equal(sms.smsReady(), false);
  env.SOH_DONATIONS_ENABLED = "1";
  assert.equal(donationAvailability(iran), "demo");
  delete env.SOH_DONATION_DEMO;
  env.VERCEL = "1";
  env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
}
assert.equal(pending.sms_status, "queued");
assert.equal(dbCalls, 0);
assert.equal(calls.length, 0);
rows.length = 0;
prefs.clear();
console.log("Disabled donations block demo mode, dispatch, scheduling and previously scheduled jobs.");

enqueue("pledge", { user_id: coordinator });
enqueue("receipt");
enqueue("distribution");
enqueue("receipt", { created_at: date(25 * 3600000) });
enqueue("receipt", { read_at: date() });
enqueue("distribution", {}, { cause_updates: false });
enqueue("receipt", {}, { sms_enabled: false });
enqueue("receipt", {}, { phone: "+12025550123" });
enqueue("pledge"); // previous coordinator
sms.scheduleDonationAlerts();
assert.equal(jobs.length, 1);
const [response] = await Promise.all([dispatch(), jobs[0]()]);
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { ok: true });
assert.equal(calls.length, 3);
const tokens = calls.map(call => {
  const form = new URLSearchParams(call.body);
  assert.deepEqual([...form.keys()].sort(), ["receptor", "template", "token"]);
  assert.equal(form.get("template"), "notice");
  return form.get("token");
});
assert.deepEqual(tokens.sort(), ["پیشنهاد", "دریافت", "گزارش"].sort());
assert.ok(rows.slice(0, 3).every(row => row.sms_status === "sent" && row.sms_sent_at));
assert.ok(rows.slice(3).every(row => row.sms_status === "skipped"));

const failed = enqueue("receipt");
outcome = "timeout";
await dispatch();
assert.equal(failed.sms_status, "failed");
outcome = "ok";
const uncertain = enqueue("receipt");
failSave = true;
assert.equal((await dispatch()).status, 502);
failSave = false;
assert.equal(uncertain.sms_status, "sending");
const waiting = enqueue("receipt");
failRead = true;
assert.equal((await dispatch()).status, 502);
assert.equal(waiting.sms_status, "queued");
assert.equal(calls.length, 5);
failRead = false;
await dispatch();
await dispatch();
assert.equal(waiting.sms_status, "sent");
assert.equal(calls.length, 6);
console.log("Queue claims, all three alerts, stale/read/opt-out filters and no repeated uncertain sends passed.");
