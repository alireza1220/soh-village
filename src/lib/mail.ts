// Server-only: sends the notification email for a contact request. Two ways, the first one that is configured wins:
//   1. SMTP (the SAME account the login emails use in Supabase): SMTP_HOST, SMTP_PORT (default 587; 465 = TLS), SMTP_USER, SMTP_PASS,
//      SMTP_SECURE ("true" forces TLS; default: TLS on port 465 only). Works with Resend, Brevo, Gmail, any provider.
//   2. Resend's API: RESEND_API_KEY (and optionally RESEND_API_URL, for tests).
// Always needed: CONTACT_NOTIFY_EMAIL (one address, or several separated by commas).
// CONTACT_FROM_EMAIL = the sender, e.g. "Soh Village <noreply@soh-village.site>": use the sender your email provider has verified (the same
// "Sender email" as in Supabase). Optional with Resend (default "Soh Village <onboarding@resend.dev>"); for SMTP it falls back to SMTP_USER when that is an address.
// All of these are server-side secrets or private settings, never public. Nothing here throws: the caller gets { ok: false, error }
// and the request is still saved.
import nodemailer from "nodemailer";
import { CONTACT_LIMITS, TOPIC_LABEL, type ContactInput } from "@/lib/contact";

const EMAIL_RE = /^[^\s@<>,;:"']+@[^\s@<>,;:"']+\.[^\s@<>,;:"']{2,}$/;
const oneLine = (v: string, n: number) => v.replace(/[\r\n\u0000-\u001f]+/g, " ").trim().slice(0, n);

export type MailResult = { ok: true } | { ok: false; error: string };

/** The addresses that get the notification (valid ones only). */
export function notifyRecipients(): string[] {
  return (process.env.CONTACT_NOTIFY_EMAIL ?? "").split(",").map((x) => x.trim()).filter((x) => EMAIL_RE.test(x));
}

function compose(req: ContactInput): { subject: string; text: string } {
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
  return { subject: `[Soh Village] ${topic}: ${oneLine(req.name, 60)}`, text: lines.join("\n") };
}

async function viaSmtp(to: string[], req: ContactInput): Promise<MailResult> {
  const host = (process.env.SMTP_HOST ?? "").trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = (process.env.SMTP_USER ?? "").trim();
  const pass = process.env.SMTP_PASS ?? "";
  const from = (process.env.CONTACT_FROM_EMAIL ?? "").trim() || (EMAIL_RE.test(user) ? `Soh Village <${user}>` : "");
  if (!from) return { ok: false, error: "no_from_address" };
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
  try {
    const transport = nodemailer.createTransport({
      host, port, secure,
      ...(user ? { auth: { user, pass } } : {}),
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
    });
    const { subject, text } = compose(req);
    await transport.sendMail({ from, to, subject, text, ...(req.email ? { replyTo: req.email } : {}) });
    return { ok: true };
  } catch (e) {
    // Only the error code goes to the database (never the message: it can contain the server's reply); e.g. EAUTH, ECONNECTION, ETIMEDOUT, EENVELOPE.
    const code = e && typeof e === "object" && "code" in e && typeof (e as { code?: unknown }).code === "string" ? (e as { code: string }).code : "error";
    return { ok: false, error: `smtp_${code}`.slice(0, 60) };
  }
}

async function viaResend(to: string[], req: ContactInput): Promise<MailResult> {
  const key = process.env.RESEND_API_KEY ?? "";
  const from = (process.env.CONTACT_FROM_EMAIL ?? "").trim() || "Soh Village <onboarding@resend.dev>";
  const url = (process.env.RESEND_API_URL ?? "").trim() || "https://api.resend.com/emails";
  const { subject, text } = compose(req);
  const body: Record<string, unknown> = { from, to, subject, text };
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

export async function sendContactEmail(req: ContactInput & { id: string }): Promise<MailResult> {
  const to = notifyRecipients();
  if (to.length === 0) return { ok: false, error: "not_configured" };
  if ((process.env.SMTP_HOST ?? "").trim()) return viaSmtp(to, req);
  if (process.env.RESEND_API_KEY) return viaResend(to, req);
  return { ok: false, error: "not_configured" };
}
