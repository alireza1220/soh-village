"use client";
import type { Locale } from "@/lib/i18n";
import type { Shot } from "@/lib/photos";
import { GALLERY_PLACE, showsIn } from "@/lib/site-photos";
import { useSitePhotos } from "@/lib/use-site-photos";

/** The "photos we need" list; a box disappears once an admin has uploaded a photo for it. */
export function MissingShots({ shots, lang }: { shots: Shot[]; lang: Locale }) {
  // This list is on the gallery page: a photo visitors can see here (or on its own page) is not asked for again.
  const done = new Set(useSitePhotos().filter((p) => showsIn(p, p.section) || showsIn(p, GALLERY_PLACE)).map((p) => p.shotId).filter(Boolean));
  const fa = lang === "fa";
  return (
    <ul className="ms-links">
      {shots.filter((s) => !done.has(s.id)).map((s) => (
        <li key={s.id} className="ms-need">
          <span className="ms-need__title">{s.title[lang]} <span className="chip">{fa ? `اولویت ${s.priority.toLocaleString("fa-IR")}` : `priority ${s.priority}`}</span></span>
          <p className="ms-sub">{s.detail[lang]}</p>
        </li>
      ))}
    </ul>
  );
}
