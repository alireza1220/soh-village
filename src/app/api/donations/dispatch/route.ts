import { timingSafeEqual } from "node:crypto";
import { donationsEnabled } from "@/lib/donation-feature";
import { dispatchDonationAlerts, smsReady } from "@/lib/donation-sms";
import { reply } from "@/lib/donations-server";
import { bearerFrom } from "@/lib/server-auth";

// Server job only. No recipient, text or delivery details come from the caller.
export async function POST(req: Request) {
  if (!donationsEnabled()) return reply({ error: "not_found" }, 404);
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  const given = Buffer.from(bearerFrom(req) ?? "");
  const expected = Buffer.from(secret);
  if (secret.length < 32 || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return reply({ error: "unauthorized" }, 401);
  }
  if (!smsReady()) return reply({ error: "not_configured" }, 503);
  return await dispatchDonationAlerts() ? reply({ ok: true }) : reply({ error: "store_failed" }, 502);
}
