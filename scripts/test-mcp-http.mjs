import assert from "node:assert/strict";
import "./register-tsx.mjs";

const { POST, GET, DELETE, OPTIONS } = await import("../src/app/api/mcp/route.ts");
const url = "https://www.soh-village.site/api/mcp";
const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
const post = (body, extra) => POST(new Request(url, { method: "POST", headers: { ...headers, ...extra }, body, duplex: "half" }));
const request = { jsonrpc: "2.0", id: 9, method: "tools/list" };
const version = "2026-07-28";
const meta = {
  "io.modelcontextprotocol/protocolVersion": version,
  "io.modelcontextprotocol/clientInfo": { name: "mock", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};
const modern = JSON.stringify({ ...request, params: { _meta: meta } });
const notification = JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" });
for (const handler of [GET, DELETE, OPTIONS]) {
  const res = handler(new Request(url));
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "POST");
  assert.equal(handler(new Request(url, { headers: { origin: "null" } })).status, 403);
}

assert.equal((await post(modern, { origin: "https://www.soh-village.site.example" })).status, 403);
assert.equal((await post(modern, { host: "example.invalid" })).status, 403);
assert.equal((await post(modern, { accept: "application/json" })).status, 406);
assert.equal((await post(modern, { "content-type": "text/plain" })).status, 415);
assert.equal((await post("bad json")).status, 400);
assert.equal((await post(JSON.stringify([request, request]))).status, 400);
const mismatch = await post(modern, { "Mcp-Method": "tools/call", "MCP-Protocol-Version": version });
assert.equal(mismatch.status, 400);
assert.equal((await mismatch.json()).error.code, -32020);
const list = await post(modern, {
  "Mcp-Method": "tools/list", "MCP-Protocol-Version": version, origin: "https://www.soh-village.site",
});
assert.equal(list.status, 200);
assert.equal(list.headers.get("cache-control"), "no-store");
assert.equal(list.headers.get("mcp-session-id"), null);
for (const tool of (await list.json()).result.tools) {
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.equal(tool.inputSchema.additionalProperties, false);
}
assert.equal((await post(notification)).status, 202);
assert.equal((await post("{}", { "content-length": "17000" })).status, 413);
let cancelled = false;
const stream = new ReadableStream({
  pull(c) { c.enqueue(new TextEncoder().encode("ب".repeat(4097))); },
  cancel() { cancelled = true; },
});
assert.equal((await post(stream, { "content-length": "1" })).status, 413);
assert.ok(cancelled);

const keepAlive = setTimeout(() => assert.fail("Body did not time out"), 6000);
try {
  assert.equal((await post(new ReadableStream({}))).status, 408);
} finally {
  clearTimeout(keepAlive);
}

// Freeze each test window. The caller cannot reset the shared local bucket with forwarded headers.
const realNow = Date.now;
let now = Date.now() + 61_000;
Date.now = () => now;
delete process.env.VERCEL;
for (let i = 0; i < 150; i++) {
  const response = await post("{}", { "content-type": "text/plain", "x-forwarded-for": "192.0.2." + i });
  assert.equal(response.status, 415);
}
const blocked = await post(notification);
assert.equal(blocked.status, 429);
assert.equal(blocked.headers.get("retry-after"), "60");
now += 60_000;
assert.equal((await post(notification)).status, 202);

process.env.VERCEL = "1";
now += 60_000;
const from = ip => ({ "x-vercel-forwarded-for": ip });
// Rotating host bits and spelling within a /64 still hits the same source limit.
for (let i = 0; i < 300; i++) {
  const ip = (i % 2 ? "2001:db8::" : "2001:0DB8:0000:0000:0000:0000:0000:") + (i + 1).toString(16);
  const res = await post("{}", { ...from(ip), "content-type": "text/plain" });
  assert.equal(res.status, i < 150 ? 415 : 429);
}
assert.equal((await post(notification, from("2001:db8::a:b:c:d"))).status, 429);
const other = from("2001:db8:0:1::1");
assert.equal((await post(notification, other)).status, 202);

// Even across many networks, junk must not use the 300 valid-message slots.
for (let i = 0; i < 1100; i++) {
  assert.equal((await post("bad json", from("2001:db8:1:" + i.toString(16) + "::"))).status, 400);
}
assert.equal((await post("{}", other)).status, 400);
assert.equal((await post(modern, { ...other, "Mcp-Method": "tools/call", "MCP-Protocol-Version": version })).status, 400);
const badMethod = await post(JSON.stringify({ ...request, method: "server/discover" }), other);
assert.match(await badMethod.text(), /"code":-32601/); // Modern method on a legacy connection.
const call = { ...request, method: "tools/call", params: { name: "search_sohi", arguments: {} } };
const legacyError = await post(JSON.stringify(call), other);
assert.match(await legacyError.text(), /"isError":true/);
const toolHeaders = { ...other, "Mcp-Method": "tools/call", "Mcp-Name": "search_sohi", "MCP-Protocol-Version": version };
const modernCall = args => JSON.stringify({ ...call, params: { ...call.params, _meta: meta, arguments: args } });
assert.equal((await (await post(modernCall({}), toolHeaders)).json()).result.isError, true);

// A provider address can carry requests for many users. Mapped IPv4 shares its bucket.
for (let i = 0; i < 150; i++) assert.equal((await post(notification, from("192.0.2.1"))).status, 202);
assert.equal((await post(notification, from("::ffff:c000:201"))).status, 429);
for (let i = 0; i < 146; i++) assert.equal((await post(notification, from("192.0.2.2"))).status, 202);
const discover = JSON.stringify({ ...request, method: "server/discover", params: { _meta: meta } });
assert.equal((await post(discover, { ...other, "Mcp-Method": "server/discover", "MCP-Protocol-Version": version })).status, 200);
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://public.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_mock";
globalThis.fetch = async () => Response.json([]);
assert.ok((await (await post(modernCall({ query: "son" }), toolHeaders)).json()).result.structuredContent);
// Exactly one remaining slot. Both sources still have room.
const last = await Promise.all([other, from("192.0.2.99")].map(source =>
  post(modern, { ...source, "Mcp-Method": "tools/list", "MCP-Protocol-Version": version })));
assert.deepEqual(last.map(r => r.status).sort(), [200, 429]);
assert.equal((await post(notification, from("192.0.2.100"))).status, 429);
now += 60_000;
assert.equal((await post(notification, from("192.0.2.1"))).status, 202);
Date.now = realNow;
console.log("MCP HTTP negotiation, origins, time and body bounds, notifications and rate limits passed.");
