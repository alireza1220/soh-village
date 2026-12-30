// The places an admin can tick for a photo, with their names. Only pages that really show uploaded photos are listed:
// the home page (highlights band), the gallery and every section page. ("village" has no page of its own: its photos are in the gallery.)
// The section list is loaded on demand, so the page text in site.ts stays out of visitors' bundles.
import { useEffect, useState } from "react";
import type { L } from "@/lib/i18n";
import { GALLERY_PLACE, HOME_PLACE } from "@/lib/site-photos";
import { categoriesOf, type Category } from "@/lib/site-layout";

export type PhotoPlace = { slug: string; name: L; /** the headed groups of that section page */ categories?: Category[] };
const FIXED: PhotoPlace[] = [
  { slug: HOME_PLACE, name: { fa: "صفحه‌ی اول (برگزیده‌ها)", en: "Home page (highlighted)" } },
  { slug: GALLERY_PLACE, name: { fa: "گالری عکس‌ها", en: "Gallery" } },
];
const VILLAGE: PhotoPlace = { slug: "village", name: { fa: "روستا", en: "The village" } };

/** `places`: what can be ticked (null while loading). `nameOf`: the name of any stored place. */
export function usePhotoPlaces(): { places: PhotoPlace[] | null; nameOf: (slug: string) => L } {
  const [places, setPlaces] = useState<PhotoPlace[] | null>(null);
  useEffect(() => {
    let alive = true;
    import("@/lib/site")
      .then(({ sections }) => { if (alive) setPlaces([...FIXED, ...sections.map((s) => ({ slug: s.slug, name: s.title, categories: categoriesOf(s.slug, s.blocks) }))]); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const nameOf = (slug: string): L => [...(places ?? FIXED), VILLAGE].find((p) => p.slug === slug)?.name ?? { fa: slug, en: slug };
  return { places, nameOf };
}
