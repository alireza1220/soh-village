import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DonationAccess } from "@/components/donation-access";
import { DonationForm } from "@/components/donation-form";
import { Arrow } from "@/components/icons";
import { MsBanner } from "@/components/ms-banner";
import { donationsEnabled } from "@/lib/donation-feature";
import { hasLocale, locales } from "@/lib/i18n";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/donate">): Promise<Metadata> {
  const { lang } = await params;
  if (!donationsEnabled() || !hasLocale(lang)) return {};
  return { title: lang === "fa" ? "همیاری با سُه · روستای سُه" : "Support Soh · Soh Village" };
}

export default async function Donate({ params }: PageProps<"/[lang]/donate">) {
  const { lang } = await params;
  if (!donationsEnabled() || !hasLocale(lang)) notFound();
  const fa = lang === "fa";
  return (
    <article className="ms-page">
      <MsBanner lang={lang} file="soh-panorama.jpg" title={fa ? "همیاری با سُه" : "Support Soh"}
        intro={fa ? "از داخل ایران برای کمک به خانواده‌های سُه یا آبادانی روستا اعلام آمادگی کنید." : "Pledge a gift from within Iran to help a family or support work in the village."} />
      <div className="wrap give-body">
        <DonationAccess lang={lang}>
          <div className="give-layout">
            <DonationForm lang={lang} />
            <aside className="give-guide" aria-labelledby="give-how">
              <h2 id="give-how">{fa ? "پس از ثبت چه می‌شود؟" : "What happens next?"}</h2>
              <ol>
                <li>{fa ? "کد پیگیری را نگه دارید. در سایت پولی پرداخت نمی‌کنید." : "Save your reference. No money changes hands on this site."}</li>
                <li>{fa ? "معتمد روستا برای هماهنگی تحویل حضوری با شما تماس می‌گیرد. اگر نظرتان عوض شد، می‌توانید همان موقع انصراف دهید." : "The village coordinator calls to arrange a handoff in person. You can change your mind when they call."}</li>
                <li>{fa ? "معتمد پس از دریافت کل مبلغ، آن را برای هدفی که انتخاب کرده‌اید ثبت می‌کند." : "The coordinator records your gift for your chosen cause once they receive the full amount."}</li>
              </ol>
              <p>{fa ? "پیش از تحویل، هویت معتمد را از راهی که به آن اطمینان دارید بررسی کنید. اطلاعات کارت یا رمز یک‌بارمصرف ندهید." : "Check the coordinator’s identity with someone you trust before meeting. Never share card details or one-time codes."}</p>
              <Link href={`/${lang}/donate/manage`} className="link-arrow" prefetch={false}>{fa ? "ورود معتمد روستا" : "Coordinator sign-in"} <Arrow /></Link>
            </aside>
          </div>
        </DonationAccess>
      </div>
    </article>
  );
}
