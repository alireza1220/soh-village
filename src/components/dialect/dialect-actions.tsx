"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { Arrow } from "@/components/icons";
import { DIALECT_KINDS, type DialectKind } from "@/lib/dialect";
import type { Locale } from "@/lib/i18n";
import { isHiddenOn } from "@/lib/site-layout";
import { useSiteLayout } from "@/lib/use-site-layout";

export const addHash = (kind: DialectKind) => kind === "word" ? "#add-word" : "#add-sentence";
// Only return through browser history when this page opened the panel.
// A bookmarked panel, or an editor opened from another page, closes in place.
export function openPanel(hash: string, event?: MouseEvent<HTMLAnchorElement>) {
  if (event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  }
  window.history.pushState({ dialectPanel: hash }, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
export function replacePanel(hash: string) {
  const fromList = window.history.state?.dialectPanel === window.location.hash;
  if (!hash && fromList) {
    window.history.back();
    return;
  }
  window.history.replaceState(fromList ? { dialectPanel: hash } : null, "", window.location.pathname + window.location.search + hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export const addLabel = {
  word: { fa: "افزودن واژه", en: "Add a word" },
  sentence: { fa: "افزودن جمله", en: "Add a sentence" },
};

export function KindIcon({ kind, size = 20 }: { kind: DialectKind; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "word" ? (
        <path d="m15 5 4 4m-16 12 5-1L21 7a2.8 2.8 0 0 0-4-4L4 16l-1 5Zm1-5 4 4" />
      ) : (
        <path d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5 4v-4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM7 9h10M7 13h6" />
      )}
    </svg>
  );
}

/** Same destinations on the dictionary banner and the site's contribution page. */
export function DialectActions({ lang, fromContribute }: { lang: Locale; fromContribute?: boolean }) {
  const layout = useSiteLayout();
  if (isHiddenOn(layout, "words/_dialect", "words")) return null;
  if (fromContribute) {
    return (
      <div className="flex flex-wrap gap-x-5">
        {DIALECT_KINDS.map(kind => (
          <Link key={kind} href={`/${lang}/words${addHash(kind)}`} className="link-arrow min-h-11">{addLabel[kind][lang]} <Arrow /></Link>
        ))}
      </div>
    );
  }
  return (
    <div className="dl-actions">
      {DIALECT_KINDS.map(kind => (
        <a key={kind} href={addHash(kind)} onClick={e => openPanel(addHash(kind), e)} className={`btn ${kind === "word" ? "btn--light" : "btn--ghost"}`}>
          <KindIcon kind={kind} /> {addLabel[kind][lang]}
        </a>
      ))}
    </div>
  );
}
