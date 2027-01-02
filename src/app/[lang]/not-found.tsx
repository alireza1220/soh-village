import Link from "next/link";
import { lang as rootLang } from "next/root-params";
import { PageBanner } from "@/components/page-banner";
import { hasLocale } from "@/lib/i18n";

const T = {
  title: { fa: "صفحه پیدا نشد", en: "Page not found" },
  text: { fa: "این صفحه پیدا نشد؛ شاید برداشته شده است.", en: "This page was not found; it may have been removed." },
  home: { fa: "خانه", en: "Home" },
};

/** Unknown addresses and removed entries: shown inside the site's header and footer, still with status 404. */
export default async function NotFound() {
  // not-found gets no params; the language is the first part of the address.
  const value = await rootLang();
  const lang = hasLocale(value) ? value : "fa";
  return (
    <>
      <PageBanner compact lang={lang} title={T.title[lang]} crumbs={[{ label: T.home[lang], href: `/${lang}` }, { label: T.title[lang] }]} />
      <div className="wrap section flex flex-col items-start gap-6">
        <p>{T.text[lang]}</p>
        <Link className="btn btn--primary" href={`/${lang}`}>{T.home[lang]}</Link>
      </div>
    </>
  );
}
