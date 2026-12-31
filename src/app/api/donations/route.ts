import { parsePledge } from "@/lib/donations";
import { scheduleDonationAlerts } from "@/lib/donation-sms";
import { donationGate, noStore, reply } from "@/lib/donations-server";
import { LIMITS } from "@/lib/limits";
import { hashedIp, rateGate, readBody, sbHeaders, UUID } from "@/lib/server-guard";
import { bearerFrom, verifyAccessToken } from "@/lib/server-auth";

// A private offer of help. Only the fields produced by parsePledge reach the
// database. Status, receipt time and coordinator identity are never donor input.
export async function POST(req: Request) {
  const gate = donationGate(req);
  if (gate instanceof Response) return gate;
  const { sb, base } = gate;
  const limited = await rateGate(sb, { ipHash: hashedIp(req) }, "contact", LIMITS.contact.ip);
  if (limited) return noStore(limited);
  const body = await readBody(req);
  if (body instanceof Response) return noStore(body);
  const parsed = parsePledge(body);
  if (!parsed.ok) return reply({ error: parsed.error }, 400);
  const token = bearerFrom(req);
  const user = token && await verifyAccessToken(token);
  if (req.headers.has("authorization") && (!user || !UUID.test(user.id))) return reply({ error: "unauthorized" }, 401);
  const pledge = { ...parsed.value, donor_id: user ? user.id : null, coordinator_id: gate.coordinatorId };
  const headers = sbHeaders(sb);
  try {
    const result = await fetch(base, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(pledge),
      cache: "no-store",
    });
    if (result.status === 409) {
      // Retrying after a lost response must never replace an existing pledge
      // or reset a receipt. The primary key serializes simultaneous attempts.
      const existing = await fetch(`${base}?select=cause,amount_toman,phone,donor_id&id=eq.${pledge.id}&limit=1`, {
        headers, cache: "no-store",
      });
      if (!existing.ok) return reply({ error: "store_failed" }, 502);
      const [row] = await existing.json();
      if (!row || row.donor_id !== pledge.donor_id || row.cause !== pledge.cause || row.amount_toman !== pledge.amount_toman || row.phone !== pledge.phone) {
        return reply({ error: "conflict" }, 409);
      }
    } else if (!result.ok) {
      return reply({ error: "store_failed" }, 502);
    }
    scheduleDonationAlerts();
    return reply({ ok: true, id: pledge.id });
  } catch {
    // Upstream error details can contain a phone number.
    return reply({ error: "store_failed" }, 502);
  }
}
