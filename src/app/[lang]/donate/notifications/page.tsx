import { notFound } from "next/navigation";
import { DonationAccess } from "@/components/donation-access";
import { DonationNotifications } from "@/components/donation-notifications";
import { MsBanner } from "@/components/ms-banner";
import { donationsEnabled } from "@/lib/donation-feature";
import { hasLocale } from "@/lib/i18n";

export const metadata = { robots: { index: false, follow: false } };

export default async function Notifications({ params }: PageProps<"/[lang]/donate/notifications">) {
  const { lang } = await params;
  if (!donationsEnabled() || !hasLocale(lang)) notFound();
  const fa = lang === "fa";
  return (
    <article>
      <MsBanner lang={lang} file="soh-panorama.jpg" title={fa ? "اعلان‌های همیاری" : "Donation notifications"}
        intro={fa ? "رسیدها، گزارش هزینه‌ها و تنظیم پیامک" : "Receipts, spending updates and SMS preferences."} />
      <div className="wrap give-body">
        <DonationAccess lang={lang} memberPage><DonationNotifications lang={lang} /></DonationAccess>
      </div>
    </article>
  );
}
