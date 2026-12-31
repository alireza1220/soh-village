import { parseDistribution, type Pledge } from "@/lib/donations";
import { scheduleDonationAlerts } from "@/lib/donation-sms";
import { donationGate, noStore, reply } from "@/lib/donations-server";
import { authenticate, readBody, sbHeaders, UUID } from "@/lib/server-guard";

const PAGE_SIZE = 25;
const COLUMNS = "id,cause,amount_toman,phone,status,created_at,resolved_at";
type StoredPledge = Pick<Pledge, "id" | "cause" | "phone" | "status"> & {
  amount_toman: number;
  created_at: string;
  resolved_at: string | null;
};

function toPledge(row: StoredPledge): Pledge {
  return {
    id: row.id, cause: row.cause, amountToman: row.amount_toman, phone: row.status === "pledged" ? row.phone : "",
    status: row.status, createdAt: row.created_at, resolvedAt: row.resolved_at,
  };
}

// The one designated local coordinator uses a normal account. Neither an
// administrator role nor a site automation key grants access to pledges.
export async function POST(req: Request) {
  const gate = donationGate(req);
  if (gate instanceof Response) return gate;
  const { sb, base, coordinatorId } = gate;
  const auth = await authenticate(req, sb, "manage");
  if (auth instanceof Response) return noStore(auth);
  if (auth.user.id.toLowerCase() !== coordinatorId) return reply({ error: "forbidden" }, 403);
  const body = await readBody(req);
  if (body instanceof Response) return noStore(body);
  const { action, status, id, offset = 0 } = body;
  const headers = sbHeaders(sb);
  try {
    if (action === "distribute") {
      const distribution = parseDistribution(body);
      if (!distribution) return reply({ error: "bad_fields" }, 400);
      const res = await fetch(`${sb.url}/rest/v1/rpc/record_soh_distribution`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ ...distribution, p_recorded_by: coordinatorId }), cache: "no-store",
      });
      const result = res.ok && await res.json();
      if (result === "ok") {
        scheduleDonationAlerts();
        return reply({ ok: true });
      }
      if (result === "conflict" || result === "insufficient_funds") return reply({ error: result }, 409);
      return reply({ error: "store_failed" }, 502);
    }
    if (action === "list") {
      if ((status !== "pledged" && status !== "received" && status !== "closed") ||
          typeof offset !== "number" || !Number.isSafeInteger(offset) || offset < 0) {
        return reply({ error: "bad_fields" }, 400);
      }
      const url = `${base}?select=${COLUMNS}&status=eq.${status}&order=created_at.desc,id.desc&limit=${PAGE_SIZE + 1}&offset=${offset}`;
      const result = await fetch(url, { headers, cache: "no-store" });
      if (!result.ok) return reply({ error: "store_failed" }, 502);
      const rows: StoredPledge[] = await result.json();
      return reply({ ok: true, pledges: rows.slice(0, PAGE_SIZE).map(toPledge), hasMore: rows.length > PAGE_SIZE });
    }
    if (action !== "resolve" || typeof id !== "string" || !UUID.test(id) ||
        (status !== "received" && status !== "closed") || body.confirmed !== true) {
      return reply({ error: "bad_fields" }, 400);
    }
    // Filter in the UPDATE itself. Two open tabs cannot both resolve one pledge.
    const result = await fetch(`${base}?id=eq.${id}&status=eq.pledged&select=id`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ status, resolved_at: new Date().toISOString(), resolved_by: coordinatorId }),
      cache: "no-store",
    });
    if (!result.ok) return reply({ error: "store_failed" }, 502);
    const [row] = await result.json();
    if (row && status === "received") scheduleDonationAlerts();
    return row ? reply({ ok: true }) : reply({ error: "conflict" }, 409);
  } catch {
    return reply({ error: "store_failed" }, 502);
  }
}
