"use client";
// Admin-only marks under an uploaded photo: highlighted, shown elsewhere, or hidden. Nothing for an ordinary photo.
import type { Locale } from "@/lib/i18n";
import { groupKey, HOME_PLACE, showsIn, type SitePhoto } from "@/lib/site-photos";
import { categoryList } from "@/lib/site-layout";
import { usePhotoPlaces } from "@/lib/use-photo-places";
import { useSiteLayout } from "@/lib/use-site-layout";

const T = {
  hiddenHere: { fa: "در این صفحه پنهان است؛ فقط مدیر می‌بیند", en: "Hidden on this page; only admins see it here" },
  highlighted: { fa: "✓ برگزیده (صفحه‌ی اول)", en: "✓ Highlighted (home page)" },
  category: { fa: "✓ دسته: ", en: "✓ Category: " },
  also: { fa: "✓ همچنین در: ", en: "✓ Also in: " },
  hidden: { fa: "پنهان در: ", en: "Hidden in: " },
};

export function PhotoPlaceMarks({ lang, photo, place, category }: { lang: Locale; photo: SitePhoto; place: string; category?: boolean }) {
  const { places, nameOf } = usePhotoPlaces();
  const { orders } = useSiteLayout();
  const inCategories = (places ?? []).flatMap((p) => (p.categories ?? []).filter((c) => orders[categoryList(c.key)]?.includes(groupKey(photo))).map((c) => `${p.name[lang]} › ${c.name[lang]}`));
  const names = (list: string[]) => list.map((x) => nameOf(x)[lang]).join(lang === "fa" ? "، " : ", ");
  const hiddenHere = category ? photo.hiddenIn.includes(place) : !showsIn(photo, place);
  const highlighted = showsIn(photo, HOME_PLACE);
  const also = photo.alsoIn.filter((x) => x !== HOME_PLACE && showsIn(photo, x));
  if (!hiddenHere && !highlighted && !also.length && !photo.hiddenIn.length && !inCategories.length) return null;
  return (
    <p className="pg-marks">
      {hiddenHere && <span className="chip chip-unverified">{T.hiddenHere[lang]}</span>}
      {inCategories.length > 0 && <span className="chip">{T.category[lang]}{inCategories.join(lang === "fa" ? "، " : ", ")}</span>}
      {highlighted && <span className="chip">{T.highlighted[lang]}</span>}
      {also.length > 0 && <span className="chip">{T.also[lang]}{names(also)}</span>}
      {photo.hiddenIn.length > 0 && <span className="chip">{T.hidden[lang]}{names(photo.hiddenIn)}</span>}
    </p>
  );
}
