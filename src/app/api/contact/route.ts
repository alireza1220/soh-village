import { LIMITS } from "@/lib/limits";
import { parseContactInput } from "@/lib/contact";
import { sendContactEmail } from "@/lib/mail";
import { bearerFrom, verifyAccessToken } from "@/lib/server-auth";
import { configGate, failure, hashedIp, rateGate, readBody, sbHeaders, UUID, type Row } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

// POST /api/contact  (PUBLIC; see src/lib/contact.ts)  the Contact us form. Saved first, emailed second (best effort).
// Rate limited per IP (kind "contact"), and per user when a valid Authorization: Bearer is sent (it only attaches the user id).
// Only a request that passes the checks is counted: refused input touches no database and never uses up the hourly limit.
// The honeypot field "homepage" is invisible to people: when it is filled the request is dropped and the bot is told "ok".
const noStore = { "Cache-Control": "no-store" };
const reply = (body: object, status = 200) => Response.json(body, { status, headers: noStore });

export async function POST(req: Request) {
  const sb = serverSupabase();
  if (!sb || configGate()) return reply({ error: "not_configured" }, 503);
  const b = await readBody(req);
  if (b instanceof Response) return reply({ error: "bad_json" }, 400);
  if (typeof b.homepage === "string" && b.homepage.trim()) return reply({ ok: true }); // a bot: pretend it worked, store nothing
  const parsed = parseContactInput(b);
  if (!parsed.ok) return reply({ error: parsed.error }, 400);
  const ipHash = hashedIp(req);
  const limited = await rateGate(sb, { ipHash }, "contact", LIMITS.contact.ip);
  if (limited) return Response.json(await limited.json(), { status: limited.status, headers: noStore });

  // A valid login is optional; it only lets admins see that the sender had an account. A bad token is ignored.
  let userId: string | null = null;
  const token = bearerFrom(req);
  if (token) {
    const u = await verifyAccessToken(token);
    if (u && UUID.test(u.id)) {
      const ul = await rateGate(sb, { ipHash, userId: u.id }, "contact", LIMITS.contact.user);
      if (ul) return Response.json(await ul.json(), { status: ul.status, headers: noStore });
      userId = u.id;
    }
  }

  try {
    const res = await fetch(`${sb.url}/rest/v1/contact_requests`, {
      method: "POST",
      headers: { ...sbHeaders(sb), "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ ...parsed.value, user_id: userId, ip_hash: ipHash }),
      cache: "no-store",
    });
    if (!res.ok) return failure("contact_insert", res);
    const row = ((await res.json()) as Row[])[0];
    if (!row) return failure("contact_insert_empty");
    // The email is best effort: its result is only recorded for the admin (and can be retried there). The visitor always gets ok.
    const sent = await sendContactEmail({ ...parsed.value, id: String(row.id) });
    await fetch(`${sb.url}/rest/v1/contact_requests?id=eq.${row.id}`, {
      method: "PATCH",
      headers: { ...sbHeaders(sb), "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(sent.ok ? { emailed: true, email_error: null } : { emailed: false, email_error: sent.error }),
      cache: "no-store",
    }).catch(() => undefined);
    return reply({ ok: true });
  } catch (e) {
    return failure("contact_exception", undefined, e);
  }
}
