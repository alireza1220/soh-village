"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Locale } from "@/lib/i18n";
import { loginHref, profileHref, safeNext } from "@/lib/return-to";
import { useNextParam } from "@/lib/use-profile";

/** Switch language and stay on the same page. */
export function LangSwitch({ lang, className }: { lang: Locale; className?: string }) {
  const path = usePathname() ?? `/${lang}`;
  const other: Locale = lang === "fa" ? "en" : "fa";
  const rest = path.startsWith(`/${lang}`) ? path.slice(lang.length + 1) : "";
  // Carry only the validated destination across login or seller setup.
  const next = useNextParam()?.replace(/^\/(fa|en)/, `/${other}`);
  const href = rest === "/login" ? loginHref(other, next)
    : rest === "/profile" ? profileHref(other, next)
    : `/${other}${rest}`;
  return (
    <Link href={href} className={className ?? "ut-link"} hrefLang={other} lang={other} onNavigate={(event) => {
      if (rest === "/login" || rest === "/profile") return;
      // Keep the reader's place: read ?query and #anchor on click, as they can change without a render.
      const here = safeNext(href + window.location.search + window.location.hash);
      if (here && here !== href) {
        event.preventDefault();
        // A full load: Next's client router would repeat the #anchor on a page it has already cached.
        window.location.assign(here);
      }
    }}>
      {other === "fa" ? "فارسی" : "English"}
    </Link>
  );
}
