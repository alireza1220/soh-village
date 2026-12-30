import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { placeHref } from "@/lib/map-places";
import { Arrow } from "./icons";

/** A link from any page to a place on the village map (ids: src/lib/map-places.ts). */
export function ShowOnMap({ lang, placeId, name }: { lang: Locale; placeId: string; name?: string }) {
  return (
    <Link className="link-arrow" href={placeHref(lang, placeId)}>
      {lang === "fa" ? "دیدن روی نقشه" : "Show on the map"}
      {name && <span className="sr-only">: {name}</span>} <Arrow />
    </Link>
  );
}
