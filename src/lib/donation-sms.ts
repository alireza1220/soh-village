import { request } from "node:https";
import { after } from "next/server";
import { donationsEnabled } from "@/lib/donation-feature";
import { UUID, sbHeaders, type Sb } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

const iranMobile = /^09[0-9]{9}$/;
const alerts = { pledge: "پیشنهاد", receipt: "دریافت", distribution: "گزارش" } as const;
const MAX_AGE = 24 * 60 * 60 * 1000;

export function smsReady(): boolean {
  if (!donationsEnabled()) return false;
  const e = process.env;
  return e.VERCEL === "1" && e.VERCEL_ENV === "production" && e.SOH_SMS_ENABLED === "1" && !e.SOH_DONATION_DEMO
    && /^[A-Za-z0-9_-]+$/.test(e.KAVENEGAR_API_KEY ?? "")
    && !!e.KAVENEGAR_CODE_TEMPLATE?.trim() && !!e.KAVENEGAR_ALERT_TEMPLATE?.trim()
    && (e.SOH_SMS_CODE_SECRET?.trim().length ?? 0) >= 32 && UUID.test(e.SOH_DONATION_COORDINATOR_ID?.trim() ?? "");
}

// Kavenegar puts the key in the URL. Use a fixed HTTPS origin with no redirects
// and keep the URL out of Next's fetch logs. Never log the response or errors.
async function lookup(phone: string, template: string, token: string): Promise<boolean> {
  if (!smsReady() || !iranMobile.test(phone)) return false;
  const body = new URLSearchParams({ receptor: phone, template: template.trim(), token }).toString();
  return new Promise<boolean>((resolve) => {
    const req = request({
      hostname: "api.kavenegar.com",
      path: `/v1/${process.env.KAVENEGAR_API_KEY}/verify/lookup.json`,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body) },
      signal: AbortSignal.timeout(5000),
    }, (res) => {
      res.on("error", () => resolve(false));
      if (res.statusCode !== 200) {
        res.destroy();
        return resolve(false);
      }
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        data += chunk;
        if (data.length > 65536) { res.destroy(); resolve(false); }
      });
      res.on("end", () => {
        try {
          const result = JSON.parse(data);
          // Accepted by the provider. A handset delivery report is separate.
          resolve(result?.return?.status === 200 && result.entries?.[0]?.messageid > 0);
        } catch { resolve(false); }
      });
    });
    req.on("error", () => resolve(false));
    req.end(body);
  }).catch(() => false);
}

export async function sendDonationCode(phone: string, code: string): Promise<boolean> {
  if (!/^[0-9]{6}$/.test(code)) return false;
  return lookup(phone, process.env.KAVENEGAR_CODE_TEMPLATE ?? "", code);
}

type Alert = { id: string; user_id: string; created_at: string; read_at: string | null; kind: keyof typeof alerts };
type Consent = { phone: string | null; sms_enabled: boolean; cause_updates: boolean; updated_at: string };

async function db(sb: Sb, path: string, patch?: object) {
  const res = await fetch(`${sb.url}/rest/v1/${path}`, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000),
    method: patch ? "PATCH" : "GET",
    headers: { ...sbHeaders(sb), "Content-Type": "application/json", Prefer: "return=representation" },
    body: patch ? JSON.stringify(patch) : undefined,
  });
  if (!res.ok) throw new Error("notification_store");
  return res.json();
}

async function deliver(sb: Sb, id: string) {
  if (!UUID.test(id)) return;
  const filter = `donation_notifications?id=eq.${id}`;
  const claimed = new Date();
  // The conditional update claims a row once, even across concurrent workers.
  // A timeout may mean an SMS was accepted. Never retry 'sending' or 'failed'.
  const [event]: Alert[] = await db(sb, `${filter}&sms_status=eq.queued&select=id,user_id,kind,created_at,read_at`,
    { sms_status: "sending", sms_attempted_at: claimed.toISOString() });
  if (!event) return;
  let status = "skipped";
  const fresh = Date.parse(event.created_at) > Date.now() - MAX_AGE;
  const currentCoordinator = event.user_id === process.env.SOH_DONATION_COORDINATOR_ID?.trim().toLowerCase();
  if (fresh && event.read_at === null && UUID.test(event.user_id) && Object.hasOwn(alerts, event.kind)
      && (event.kind !== "pledge" || currentCoordinator)) {
    // Only the separately verified number in current preferences is eligible.
    // Neither a pledge phone nor a profile phone is a subscription.
    let settings: Consent[];
    try {
      settings = await db(sb,
        `notification_settings?user_id=eq.${event.user_id}&select=phone,sms_enabled,cause_updates,updated_at&limit=1`);
    } catch (error) {
      // This is the only safe retry point. No provider call has been made.
      await db(sb, `${filter}&sms_status=eq.sending&select=id`, { sms_status: "queued", sms_attempted_at: null });
      throw error;
    }
    const [prefs] = settings;
    if (prefs?.sms_enabled === true && prefs.phone && iranMobile.test(prefs.phone)
        && Date.parse(prefs.updated_at) <= claimed.getTime()
        && (event.kind !== "distribution" || prefs.cause_updates === true)) {
      const accepted = await lookup(prefs.phone, process.env.KAVENEGAR_ALERT_TEMPLATE ?? "", alerts[event.kind]);
      status = accepted ? "sent" : "failed";
    }
  }
  await db(sb, `${filter}&sms_status=eq.sending&select=id`,
    { sms_status: status, sms_sent_at: status === "sent" ? new Date().toISOString() : null });
}

// A bounded pass is safe to repeat. Future runs only pick up unclaimed rows.
export async function dispatchDonationAlerts(): Promise<boolean> {
  const sb = serverSupabase();
  if (!sb || !smsReady()) return false;
  try {
    const rows: { id: string }[] = await db(sb,
      "donation_notifications?select=id&sms_status=eq.queued&order=created_at.asc,id.asc&limit=12");
    let ok = true;
    for (let i = 0; i < rows.length; i += 4) {
      const batch = await Promise.allSettled(rows.slice(i, i + 4).map(({ id }) => deliver(sb, id)));
      if (batch.some((result) => result.status === "rejected")) ok = false;
    }
    return ok;
  } catch { return false; }
}

export function scheduleDonationAlerts(): void {
  if (smsReady()) after(async () => { await dispatchDonationAlerts(); });
}
