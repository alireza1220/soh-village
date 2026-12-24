import type { Locale } from "@/lib/i18n";
import type { ReactNode } from "react";
import { photos, showShotPlaceholders, shots } from "@/lib/photos";
import { SectionPhotos } from "./photo-strip-client";

// Photos for a section: a pale band of real photos above the page content (below it with `after`), "photo needed" boxes below it.
// The photos in the code are chosen here; the client part adds the ones admins uploaded (they fill the boxes) and the admin upload tools.
// skipFirst: the first photo of the section is already the page banner, so it is not repeated here.
export function PhotoStrip({ section, lang, skipFirst, after, children }: { section: string; lang: Locale; skipFirst?: boolean; after?: boolean; children?: ReactNode }) {
  const all = photos.filter((p) => p.section === section);
  const have = skipFirst ? all.slice(1) : all;
  const needed = showShotPlaceholders ? shots.filter((s) => s.section === section && !photos.some((p) => p.scope === "soh" && p.file.startsWith(s.id))) : [];
  return <SectionPhotos section={section} lang={lang} have={have} needed={needed} after={after}>{children}</SectionPhotos>;
}
