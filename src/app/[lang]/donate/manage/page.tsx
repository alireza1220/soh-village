import Link from "next/link";
import { notFound } from "next/navigation";
import { DonationAccess } from "@/components/donation-access";
import { DonationReview } from "@/components/donation-review";
import { MsBanner } from "@/components/ms-banner";
import { donationsEnabled } from "@/lib/donation-feature";
import { hasLocale, locales } from "@/lib/i18n";

export const metadata = { robots: { index: false, follow: false } };

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export default async function Manage({ params }: PageProps<"/[lang]/donate/manage">) {
  const { lang } = await params;
  if (!donationsEnabled() || !hasLocale(lang)) notFound();
  const fa = lang === "fa";
  return (
    <article className="ms-page">
      <MsBanner lang={lang} file="soh-panorama.jpg" title={fa ? "پیگیری کمک‌ها" : "Review pledges"}
        intro={fa ? "فقط معتمد روستا به این فهرست دسترسی دارد." : "Only the designated village coordinator can open this list."} />
      <div className="wrap give-body">
        <DonationAccess lang={lang}><DonationReview lang={lang} /></DonationAccess>
        <Link href={`/${lang}/donate`} className="link-arrow mt-6">{fa ? "بازگشت به همیاری با سُه" : "Back to Support Soh"}</Link>
      </div>
    </article>
  );
}
