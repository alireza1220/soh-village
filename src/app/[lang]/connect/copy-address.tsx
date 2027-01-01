"use client";

import { useState } from "react";
import { copyText } from "@/components/market-utils";
import type { Locale } from "@/lib/i18n";

export function CopyAddress({ lang, url }: { lang: Locale; url: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const fa = lang === "fa";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button className="btn btn--primary" type="button" onClick={async () => setCopied(await copyText(url))} onBlur={() => setCopied(null)}>
        {fa ? "کپی نشانی" : "Copy address"}
      </button>
      <span role="status" className="ms-sub">
        {copied === true && (fa ? "کپی شد" : "Copied")}
        {copied === false && (fa ? "نشانی بالا را انتخاب و کپی کنید." : "Select and copy the address above.")}
      </span>
    </div>
  );
}
