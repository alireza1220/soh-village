import { createHmac, randomInt } from "node:crypto";
import { pledgeRef } from "@/lib/donations";
import { donationGate, noStore, reply } from "@/lib/donations-server";
import { sendDonationCode, smsReady } from "@/lib/donation-sms";
import { normalizePhone, toAsciiDigits } from "@/lib/profile";
import { authenticate, rateGate, readBody, sbHeaders } from "@/lib/server-guard";

export async function POST(req: Request) {
  const gate = donationGate(req, "member");
  if (gate instanceof Response) return gate;
  const { sb, mode } = gate;
  const auth = await authenticate(req, sb, "profile");
  if (auth instanceof Response) return noStore(auth);
  const b = await readBody(req);
  if (b instanceof Response) return noStore(b);
  const id = auth.user.id;
  const mine = `user_id=eq.${id}`;
  const demo = mode === "demo";
  const sms = demo || smsReady();
  const failed = () => reply({ error: "store_failed" }, 502);
  const request = (path: string, data?: object, method = data ? "POST" : "GET", prefer?: string) =>
    fetch(`${sb.url}/rest/v1/${path}`, {
      method, headers: { ...sbHeaders(sb), "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
      body: data && JSON.stringify(data), cache: "no-store",
    });
  try {
    if (b.action === "list") {
      const columns = "id,kind,cause,amount_toman,created_at,read_at,purpose,pledge_id";
      const [feed, prefs] = await Promise.all([
        request(`donation_notifications?${mine}&select=${columns}&order=created_at.desc,id.desc&limit=50`),
        request(`notification_settings?${mine}&select=sms_enabled,phone,cause_updates&limit=1`),
      ]);
      if (!feed.ok || !prefs.ok) return failed();
      const [pref] = await prefs.json();
      const rows = await feed.json();
      const notifications = rows.map((row: Record<string, unknown>) => ({
        id: row.id, kind: row.kind, cause: row.cause, amountToman: row.amount_toman,
        createdAt: row.created_at, read: !!row.read_at, purpose: row.purpose ?? null,
        reference: typeof row.pledge_id === "string" ? pledgeRef(row.pledge_id) : null,
      }));
      return reply({
        ok: true, notifications, smsEnabled: pref?.sms_enabled === true, causeUpdates: pref?.cause_updates !== false,
        maskedPhone: pref?.sms_enabled && pref.phone ? "•••••••" + pref.phone.slice(-4) : null, smsAvailable: sms,
      });
    }
    if (b.action === "read") {
      const res = await request(`donation_notifications?${mine}&read_at=is.null`, { read_at: new Date().toISOString() }, "PATCH");
      return res.ok ? reply({ ok: true }) : failed();
    }
    if (b.action === "preferences") {
      // Enabling SMS is possible only by verifying the separate challenge.
      const patch = b.smsEnabled === false ? { sms_enabled: false, phone: null }
        : b.smsEnabled === undefined && typeof b.causeUpdates === "boolean" ? { cause_updates: b.causeUpdates } : null;
      if (!patch) return reply({ error: "bad_fields" }, 400);
      const res = await request("notification_settings?on_conflict=user_id",
        { user_id: id, ...patch }, "POST", "resolution=merge-duplicates,return=minimal");
      return res.ok ? reply({ ok: true }) : failed();
    }
    if (b.action !== "requestCode" && b.action !== "verifyCode") return reply({ error: "bad_fields" }, 400);
    if (mode === "outside") return reply({ error: "iran_only" }, 403);
    if (!sms) return reply({ error: "not_configured" }, 503);
    const secret = demo ? "local-mock-only" : process.env.SOH_SMS_CODE_SECRET!;
    const hash = (code: string) => createHmac("sha256", secret).update(`${id}:${code}`).digest("hex");
    if (b.action === "requestCode") {
      const phone = normalizePhone(b.phone);
      if (!phone) return reply({ error: "bad_phone" }, 400);
      const limited = await rateGate(sb, { ipHash: auth.ipHash, userId: id }, "contact", 6);
      if (limited) return noStore(limited);
      const code = String(randomInt(100000, 1000000));
      const res = await request("rpc/request_donation_sms", { p_user_id: id, p_phone: phone, p_hash: hash(code) });
      if (!res.ok) return failed();
      if (await res.json() !== true) return reply({ error: "rate_limited" }, 429);
      if (demo) return reply({ ok: true, demoCode: code });
      if (!await sendDonationCode(phone, code)) {
        await request(`donation_sms_verifications?${mine}&code_hash=eq.${hash(code)}`, undefined, "DELETE");
        return failed();
      }
      return reply({ ok: true });
    }
    const code = typeof b.code === "string" ? toAsciiDigits(b.code.trim()) : "";
    if (!/^\d{6}$/.test(code)) return reply({ error: "bad_code" }, 400);
    const res = await request("rpc/verify_donation_sms", { p_user_id: id, p_hash: hash(code) });
    if (!res.ok) return failed();
    return await res.json() === true ? reply({ ok: true }) : reply({ error: "bad_code" }, 400);
  } catch {
    return failed();
  }
}
