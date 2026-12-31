import { donationsEnabled } from "@/lib/donation-feature";
import { secretsReady } from "@/lib/secrets";
import { UUID } from "@/lib/server-guard";
import { publicSupabase, serverSupabase } from "@/lib/supabase";

type RequestHeaders = Pick<Headers, "get">;

// Check the same conditions on the page and on each POST. Only trust Vercel's
// country header on that platform. The local demo must use a loopback database.
export function donationAvailability(headers: RequestHeaders): "off" | "outside" | "open" | "demo" {
  if (!donationsEnabled()) return "off";
  const sb = serverSupabase();
  if (!sb || !publicSupabase() || !secretsReady() || !UUID.test(coordinatorId())) return "off";
  const country = headers.get("x-vercel-ip-country");
  if (process.env.SOH_DONATION_DEMO === "1") {
    if (process.env.VERCEL === "1" || !isLocalMock(sb.url)) return "off";
    return country === null || country === "IR" ? "demo" : "outside";
  }
  if (process.env.VERCEL !== "1") return "off";
  return country === "IR" ? "open" : "outside";
}

function isLocalMock(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      && !u.username && !u.password && u.pathname === "/" && !u.search && !u.hash;
  } catch {
    return false;
  }
}

function coordinatorId() {
  return process.env.SOH_DONATION_COORDINATOR_ID?.trim().toLowerCase() ?? "";
}

export function noStore(response: Response) {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function reply(body: object, status = 200) {
  return noStore(Response.json(body, { status }));
}

// Account reports and inboxes are available to members anywhere. Donation
// submissions, coordinator actions and SMS enrollment still require Iran.
export function donationGate(req: Request, scope: "iran" | "member" = "iran") {
  if (!donationsEnabled()) return reply({ error: "not_found" }, 404);
  const mode = donationAvailability(req.headers);
  const sb = serverSupabase();
  if (!sb || mode === "off") return reply({ error: "not_configured" }, 503);
  if (scope === "iran" && mode === "outside") return reply({ error: "iran_only" }, 403);
  return { sb, mode, coordinatorId: coordinatorId(), base: `${sb.url}/rest/v1/donation_pledges` };
}
