"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Locale } from "@/lib/i18n";
import { loginHref, profileHref } from "@/lib/return-to";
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
    <Link href={href} className={className ?? "ut-link"} hrefLang={other} lang={other}>
      {other === "fa" ? "فارسی" : "English"}
    </Link>
  );
}
