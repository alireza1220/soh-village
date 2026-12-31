import { notFound } from "next/navigation";
import { DonationAccess } from "@/components/donation-access";
import { DonationReport } from "@/components/donation-report";
import { MsBanner } from "@/components/ms-banner";
import { donationsEnabled } from "@/lib/donation-feature";
import { hasLocale } from "@/lib/i18n";

export const metadata = { robots: { index: false, follow: false } };

export default async function Report({ params }: PageProps<"/[lang]/donate/report">) {
  const { lang } = await params;
  if (!donationsEnabled() || !hasLocale(lang)) notFound();
  const fa = lang === "fa";
  return (
    <article>
      <MsBanner lang={lang} file="soh-panorama.jpg" title={fa ? "شفافیت مالی همیاری" : "Donation transparency"}
        intro={fa ? "کمک‌های دریافتی، موارد مصرف و ماندهٔ هر بخش به تومان" : "See what came in, how it was used and what remains for each cause."} />
      <div className="wrap give-body">
        <DonationAccess lang={lang} memberPage><DonationReport lang={lang} /></DonationAccess>
      </div>
    </article>
  );
}
