"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import { pageLoginHref } from "@/lib/return-to";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  window.addEventListener("soh:market-url", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("soh:market-url", onChange);
  };
}
const suffix = () => window.location.search + window.location.hash;

export function PageLoginLink({ lang, children, className, signup = false, onClick }: {
  lang: Locale; children: ReactNode; className: string; signup?: boolean; onClick?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const current = useSyncExternalStore(subscribe, suffix, () => "");
  const href = pageLoginHref(lang, pathname, current, signup);
  return (
    <Link className={className} href={href} onClick={onClick} onNavigate={event => {
      // Filters may change with replaceState, which doesn't fire a browser event.
      const latest = pageLoginHref(lang, window.location.pathname, suffix(), signup);
      if (latest !== href) {
        event.preventDefault();
        router.push(latest);
      }
    }}>{children}</Link>
  );
}
