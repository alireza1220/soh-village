import { isPurpose, type ReportEntry } from "@/lib/donations";
import { donationGate, noStore, reply } from "@/lib/donations-server";
import { authenticate, sbHeaders } from "@/lib/server-guard";

// Reports are available to every signed-in member. The Iran restriction applies
// to giving and managing gifts, not to viewing the aggregate accounts.
export async function POST(req: Request) {
  const gate = donationGate(req, "member");
  if (gate instanceof Response) return gate;
  const { sb } = gate;
  const auth = await authenticate(req, sb, "profile");
  if (auth instanceof Response) return noStore(auth);
  const fail = () => reply({ error: "store_failed" }, 502);
  try {
    const res = await fetch(`${sb.url}/rest/v1/rpc/soh_donation_report`, {
      method: "POST", headers: { ...sbHeaders(sb), "Content-Type": "application/json" }, body: "{}", cache: "no-store",
    });
    if (!res.ok) return fail();
    const rows = await res.json();
    if (!Array.isArray(rows)) return fail();
    // Allow-list exactly the four aggregate fields. Never pass through database rows.
    const entries: ReportEntry[] = [];
    let total = 0;
    for (const { month, cause, purpose, amount_toman: amount } of rows) {
      if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
          (cause !== "families" && cause !== "village") ||
          !(purpose === "received" || isPurpose(cause, purpose)) ||
          !Number.isSafeInteger(amount) || amount < 1 || !Number.isSafeInteger(total + amount)) return fail();
      total += amount;
      entries.push({ month, cause, purpose, amountToman: amount });
    }
    return reply({ ok: true, entries });
  } catch {
    return fail();
  }
}
