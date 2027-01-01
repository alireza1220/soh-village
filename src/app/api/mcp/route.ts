import { isIP, SocketAddress } from "node:net";
import { classifyInboundRequest, isSpecType, localhostAllowedHostnames, validateHostHeader } from "@modelcontextprotocol/server";
import { boundedJson } from "@/lib/mcp/bounded-json";
import { mcp, toolInputs } from "@/lib/mcp/server";
import { SITE_URL } from "@/lib/search-metadata";

export const runtime = "nodejs";
export const maxDuration = 10;

const origins = new Set([SITE_URL, "https://soh-village.site", "https://claude.ai", "https://chatgpt.com"]);
const hosts = [new URL(SITE_URL).hostname, "soh-village.site", ...localhostAllowedHostnames()];
const noStore = { "Cache-Control": "no-store" };

function allowed(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  if (!validateHostHeader(host, hosts).ok) return false;
  const origin = request.headers.get("origin");
  return origin === null || origins.has(origin) ||
    (localhostAllowedHostnames().includes(url.hostname) && origin === url.origin);
}

// Use only Vercel's proxy-supplied IP. Local deployments share a single bucket.
function clientKey(headers: Headers) {
  const address = process.env.VERCEL === "1" ? headers.get("x-vercel-forwarded-for") : null;
  if (!address || !isIP(address)) return "shared";
  if (!address.includes(":")) return address;
  // Canonicalize case, zeroes and mapped IPv4, then expand :: before taking the /64.
  const ip = new SocketAddress({ address: address.split("%")[0], family: "ipv6" }).address;
  if (ip.startsWith("::ffff:") && ip.includes(".")) return ip.slice(7);
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [], right = tail ? tail.split(":") : [];
  return [...left, ...Array(8 - left.length - right.length).fill("0"), ...right].slice(0, 4).join(":");
}

// Legacy MCP can return HTTP 200 for JSON-RPC and tool input errors. Use the
// SDK's guards and the registered schemas to charge only supported messages.
function chargeable(body: object) {
  const { kind } = classifyInboundRequest({ httpMethod: "POST", body });
  if (kind === "reject") return false;
  if (!("id" in body)) return isSpecType.ClientNotification(body);
  if (!isSpecType.ClientRequest(body)) return false;
  if (body.method !== "tools/call") {
    const handshake = kind === "modern" ? "server/discover" : "initialize";
    return body.method === handshake || body.method === "tools/list" || body.method === "ping";
  }
  const { name, arguments: args = {} } = body.params;
  return Object.hasOwn(toolInputs, name) && toolInputs[name as keyof typeof toolInputs].safeParse(args).success;
}

let budget = { reset: 0, counts: new Map<string, number>(), total: 0 };
function currentBudget() {
  const now = Date.now();
  if (now >= budget.reset) budget = { reset: now + 60_000, counts: new Map(), total: 0 };
  return budget;
}

function limited(reset: number) {
  return reject(429, -32000, "Too many requests", { "Retry-After": String(Math.ceil((reset - Date.now()) / 1000)) });
}

function reject(status: number, code: number, message: string, headers?: Record<string, string>) {
  return Response.json({ jsonrpc: "2.0", error: { code, message } }, { status, headers: { ...noStore, ...headers } });
}

export async function POST(request: Request) {
  if (!allowed(request)) return reject(403, -32000, "Forbidden");
  // Charge junk to its source only. Bound memory even if every address sends junk.
  const { counts, reset } = currentBudget();
  const key = clientKey(request.headers);
  const count = counts.get(key) ?? 0;
  if (count >= 150) return limited(reset);
  if (!count && counts.size >= 1024) counts.delete(counts.keys().next().value!);
  counts.set(key, count + 1);
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return reject(415, -32000, "Expected application/json");
  const accept = request.headers.get("accept")?.split(",").map(item => item.split(";")[0].trim().toLowerCase());
  if (!accept?.includes("application/json") || !accept.includes("text/event-stream")) {
    return reject(406, -32000, "Accept both application/json and text/event-stream");
  }

  const timeout = AbortSignal.timeout(3000);
  let parsedBody: unknown;
  try {
    const signal = AbortSignal.any([timeout, request.signal]);
    parsedBody = (await boundedJson(request, 16 * 1024, signal)).data;
  } catch (error) {
    if (timeout.aborted) return reject(408, -32000, "Request body timed out");
    if (error instanceof RangeError) return reject(413, -32000, "Request body too large");
    return reject(400, -32700, "Invalid JSON");
  }
  // Disallow legacy batches too. A single rate-limited POST can invoke at most one tool.
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
    return reject(400, -32600, "Expected one JSON-RPC message");
  }
  // Reserve before dispatch so concurrent requests cannot overspend the cap.
  // Refund transport rejections (e.g. mismatched MCP headers) in the same window.
  const shared = currentBudget();
  if (shared.total >= 300) return limited(shared.reset);
  const charge = chargeable(parsedBody);
  if (charge) shared.total++;
  const response = await mcp.fetch(request, { parsedBody });
  if (charge && !response.ok) shared.total--;
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function unsupported(request: Request) {
  if (!allowed(request)) return reject(403, -32000, "Forbidden");
  return new Response(null, { status: 405, headers: { ...noStore, Allow: "POST" } });
}

export { unsupported as GET, unsupported as DELETE, unsupported as PUT, unsupported as PATCH, unsupported as OPTIONS };
