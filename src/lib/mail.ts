
// Server-only: sends the notification email for a contact request through Resend (https://resend.com), a plain REST call, no package.
// Env (all server-side, never public): RESEND_API_KEY, CONTACT_NOTIFY_EMAIL (one address or several, comma separated),
// CONTACT_FROM_EMAIL (optional; default "Soh Village <onboarding@resend.dev>", which Resend allows only towards the account owner's own address;
// to mail anyone else verify a domain in Resend and use an address on it), RESEND_API_URL (optional; tests point it at a mock).
// Nothing here throws: the caller gets { ok: false, error } and the request is still saved.
import { CONTACT_LIMITS, TOPIC_LABEL, type ContactInput } from "@/lib/contact";

const EMAIL_RE = /^[^\s@<>,;:"']+@[^\s@<>,;:"']+\.[^\s@<>,;:"']{2,}$/;
const oneLine = (v: string, n: number) => v.replace(/[\r\n\u0000-\u001f]+/g, " ").trim().slice(0, n);

export type MailResult = { ok: true } | { ok: false; error: string };

/** The addresses that get the notification (valid ones only). */
export function notifyRecipients(): string[] {
  return (process.env.CONTACT_NOTIFY_EMAIL ?? "").split(",").map((x) => x.trim()).filter((x) => EMAIL_RE.test(x));
}

export async function sendContactEmail(req: ContactInput & { id: string }): Promise<MailResult> {
  const key = process.env.RESEND_API_KEY ?? "";
  const to = notifyRecipients();
  if (!key || to.length === 0) return { ok: false, error: "not_configured" };
  const from = (process.env.CONTACT_FROM_EMAIL ?? "").trim() || "Soh Village <onboarding@resend.dev>";
  const url = (process.env.RESEND_API_URL ?? "").trim() || "https://api.resend.com/emails";
  const topic = TOPIC_LABEL[req.topic].en;
  const lines = [
    `A new request from the Soh Village website (${req.lang === "fa" ? "Persian" : "English"} page).`,
    "",
    `Topic: ${topic}`,
    `Name: ${req.name}`,
    `Email: ${req.email ?? "-"}`,
    `Phone: ${req.phone ?? "-"}`,
    "",
    "Message:",
    req.message.slice(0, CONTACT_LIMITS.message),
    "",
    "Open the Requests tab in the admin area to mark it read or done.",
  ];
  const body: Record<string, unknown> = { from, to, subject: `[Soh Village] ${topic}: ${oneLine(req.name, 60)}`, text: lines.join("\n") };
  if (req.email) body.reply_to = req.email;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? { ok: true } : { ok: false, error: `http_${res.status}` };
  } catch {
    return { ok: false, error: "network" };
  }
}
