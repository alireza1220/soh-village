import { adminGate, likeValue, offsetOf, PAGE_SIZE, queryOf, totalOf } from "@/lib/admin-server";
import { CONTACT_LIMITS, contactFromRow, isContactStatus, parseContactInput } from "@/lib/contact";
import { sendContactEmail } from "@/lib/mail";
import { failure, json, sbHeaders, UUID, type Row } from "@/lib/server-guard";

// POST /api/admin/requests  (admins only; see src/lib/admin-types.ts)  the Contact us requests visitors sent. Private data.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, body: b } = ctx;
  const base = `${sb.url}/rest/v1/contact_requests`;
  const headers = sbHeaders(sb);
  try {
    if (b.action === "list") {
      const status = b.status === undefined || b.status === null ? "all" : b.status;
      if (status !== "all" && !isContactStatus(status)) return json({ error: "bad_status" }, 400);
      let filter = status === "all" ? "" : `&status=eq.${status}`;
      const q = queryOf(b.q);
      if (q) filter += `&or=${encodeURIComponent(`(name.ilike.${likeValue(q)},email.ilike.${likeValue(q)},phone.ilike.${likeValue(q)},message.ilike.${likeValue(q)})`)}`;
      const res = await fetch(`${base}?select=*${filter}&order=created_at.desc&limit=${PAGE_SIZE}&offset=${offsetOf(b.offset)}`, { headers: { ...headers, Prefer: "count=exact" }, cache: "no-store" });
      if (!res.ok) return failure("admin_requests_list", res);
      return json({ ok: true, requests: ((await res.json()) as Row[]).map(contactFromRow), total: totalOf(res) });
    }

    if (!["set_status", "set_note", "resend", "delete"].includes(String(b.action))) return json({ error: "bad_action" }, 400);
    const id = typeof b.id === "string" ? b.id : "";
    if (!UUID.test(id)) return json({ error: "not_found" }, 404);

    if (b.action === "delete") {
      const res = await fetch(`${base}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
      if (!res.ok) return failure("admin_requests_delete", res);
      if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
      return json({ ok: true });
    }

    const patch = async (fields: Row) => {
      const res = await fetch(`${base}?id=eq.${id}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify(fields), cache: "no-store" });
      if (!res.ok) return failure("admin_requests_update", res);
      const row = ((await res.json()) as Row[])[0];
      return row ? row : json({ error: "not_found" }, 404);
    };

    if (b.action === "set_status") {
      if (!isContactStatus(b.status)) return json({ error: "bad_status" }, 400);
      const out = await patch({ status: b.status });
      return out instanceof Response ? out : json({ ok: true, request: contactFromRow(out) });
    }

    if (b.action === "set_note") {
      const note = typeof b.note === "string" ? b.note.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() : null;
      if (note === null) return json({ error: "bad_fields" }, 400);
      if (note.length > CONTACT_LIMITS.note) return json({ error: "too_long" }, 400);
      const out = await patch({ admin_note: note || null });
      return out instanceof Response ? out : json({ ok: true, request: contactFromRow(out) });
    }

    // resend: try the notification email again for this request (for example after the mail settings were fixed).
    const fr = await fetch(`${base}?select=*&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
    if (!fr.ok) return failure("admin_requests_find", fr);
    const cur = ((await fr.json()) as Row[])[0];
    if (!cur) return json({ error: "not_found" }, 404);
    const parsed = parseContactInput({ topic: cur.topic, name: cur.name, email: cur.email, phone: cur.phone, message: cur.message, lang: cur.lang });
    if (!parsed.ok) return json({ error: "bad_fields" }, 400);
    const sent = await sendContactEmail({ ...parsed.value, id });
    const out = await patch(sent.ok ? { emailed: true, email_error: null } : { emailed: false, email_error: sent.error });
    if (out instanceof Response) return out;
    if (!sent.ok) return json({ error: "mail_failed", request: contactFromRow(out) }, 502);
    return json({ ok: true, request: contactFromRow(out) });
  } catch (e) {
    return failure("admin_requests_exception", undefined, e);
  }
}
