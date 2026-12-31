import { headers } from "next/headers";
import { NavLink } from "@/components/nav-link";
import { Suspense, type ReactNode } from "react";
import { donationAvailability } from "@/lib/donations-server";
import type { Locale } from "@/lib/i18n";
import "@/styles/donations.css";

type Props = { lang: Locale; children: ReactNode; memberPage?: boolean };

// Keep the request-dependent check inside Suspense. The APIs check access again.
export function DonationAccess(props: Props) {
  return (
    <Suspense fallback={<p role="status">{props.lang === "fa" ? "در حال بررسی دسترسی…" : "Checking availability…"}</p>}>
      <Availability {...props} />
    </Suspense>
  );
}

async function Availability({ lang, children, memberPage }: Props) {
  const fa = lang === "fa";
  const mode = donationAvailability(await headers());
  if (mode === "off") {
    return <p className="notice" role="status">{fa ? "ثبت کمک هنوز فعال نیست. لطفاً پول یا اطلاعات بانکی نفرستید." : "Pledges are not open yet. Please do not send money or bank details."}</p>;
  }
  return (
    <>
      <nav className="give-nav" aria-label={fa ? "همیاری" : "Giving"}>
        <NavLink href={`/${lang}/donate`}>{fa ? "ثبت کمک" : "Pledge"}</NavLink>
        <NavLink href={`/${lang}/donate/report`}>{fa ? "شفافیت مالی" : "Transparency"}</NavLink>
        <NavLink href={`/${lang}/donate/notifications`}>{fa ? "اعلان‌ها و پیامک" : "Notifications"}</NavLink>
      </nav>
      {mode === "demo" && <p className="give-demo" role="note">{fa ? "نسخهٔ آزمایشی محلی · فقط از شمارهٔ ساختگی استفاده کنید. هیچ تماسی گرفته نمی‌شود." : "Local demo · Use a fictional number. No one will be contacted."}</p>}
      {mode === "outside" && !memberPage ?
        <p className="notice" role="status">{fa ? "همیاری فقط از داخل ایران امکان‌پذیر است. موقعیت اینترنت شما در ایران تشخیص داده نشد." : "Giving is available only within Iran. We couldn’t confirm an Iranian network location."}</p>
        : children}
    </>
  );
}
