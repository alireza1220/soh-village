"use client";

import Link from "next/link";
import { useState } from "react";
import type { Locale } from "@/lib/i18n";

/** Narrow strip above everything, on every page. Closing it lasts only until the site is opened again. */
export function AiRibbon({ lang }: { lang: Locale }) {
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  const fa = lang === "fa";
  return (
    <aside className="ai-ribbon" aria-label={fa ? "هوش مصنوعی" : "AI"}>
      <Link href={`/${lang}/connect`} className="ai-ribbon__link">
        {fa ? "اتصال اطلاعات سُه به هوش مصنوعی" : "Connect Soh to your AI"}
        <span aria-hidden="true">{fa ? " ←" : " →"}</span>
      </Link>
      <button type="button" className="ai-ribbon__close" onClick={() => setClosed(true)} aria-label={fa ? "بستن نوار" : "Close this strip"}>
        ×
      </button>
    </aside>
  );
}
