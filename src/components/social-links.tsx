"use client";
// The social icons (header bar, footer, mobile menu). An icon with several pages (Instagram: three) opens a small menu of those pages;
// the others are plain links. Escape or a click outside closes the menu; the pages are normal links that open in a new tab.
import { useEffect, useId, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { socialLinks, type SocialLink } from "@/lib/social";
import { SocialIcon } from "@/components/icons";

const T = {
  pick: { fa: "انتخاب صفحه", en: "choose a page" },
  menu: { fa: "صفحه‌های", en: "Pages of" },
};

function Multi({ s, lang, size, up }: { s: SocialLink; lang: Locale; size: number; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <span className="social-multi" ref={root}>
      <button ref={btn} type="button" className="icon-btn" aria-expanded={open} aria-controls={id} aria-label={`${s.label[lang]}: ${T.pick[lang]}`} onClick={() => setOpen((o) => !o)}>
        <SocialIcon id={s.id} size={size} />
      </button>
      {open && (
        <ul id={id} className={`social-pop${up ? " social-pop--up" : ""}`} aria-label={`${T.menu[lang]} ${s.label[lang]}`}>
          {s.accounts!.map((a) => (
            <li key={a.href}>
              <a href={a.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
                <bdi dir="ltr">{a.handle}</bdi>
                <span className="sr-only">{lang === "fa" ? " (در زبانه‌ی جدید باز می‌شود)" : " (opens in a new tab)"}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** All social icons, in order. `size` = icon size in px; `up` opens a menu upwards (footer, bottom of the mobile menu). */
export function SocialLinks({ lang, size = 20, up }: { lang: Locale; size?: number; up?: boolean }) {
  return (
    <>
      {socialLinks.map((s) =>
        s.accounts && s.accounts.length > 1 ? (
          <Multi key={s.id} s={s} lang={lang} size={size} up={up} />
        ) : (
          <a key={s.id} className="icon-btn" href={s.href} target="_blank" rel="noopener noreferrer" aria-label={s.label[lang]}>
            <SocialIcon id={s.id} size={size} />
          </a>
        ),
      )}
    </>
  );
}
