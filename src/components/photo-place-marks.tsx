"use client";
// Admin-only marks under an uploaded photo: highlighted, shown elsewhere, or hidden. Nothing for an ordinary photo.
import type { Locale } from "@/lib/i18n";
import { HOME_PLACE, showsIn, type SitePhoto } from "@/lib/site-photos";
import { usePhotoPlaces } from "@/lib/use-photo-places";

const T = {
  hiddenHere: { fa: "در این صفحه پنهان است؛ فقط مدیر می‌بیند", en: "Hidden on this page; only admins see it here" },
  highlighted: { fa: "✓ برگزیده (صفحه‌ی اول)", en: "✓ Highlighted (home page)" },
  also: { fa: "✓ همچنین در: ", en: "✓ Also in: " },
  hidden: { fa: "پنهان در: ", en: "Hidden in: " },
};

export function PhotoPlaceMarks({ lang, photo, place }: { lang: Locale; photo: SitePhoto; place: string }) {
  const { nameOf } = usePhotoPlaces();
  const names = (list: string[]) => list.map((x) => nameOf(x)[lang]).join(lang === "fa" ? "، " : ", ");
  const hiddenHere = !showsIn(photo, place);
  const highlighted = showsIn(photo, HOME_PLACE);
  const also = photo.alsoIn.filter((x) => x !== HOME_PLACE && showsIn(photo, x));
  if (!hiddenHere && !highlighted && !also.length && !photo.hiddenIn.length) return null;
  return (
    <p className="pg-marks">
      {hiddenHere && <span className="chip chip-unverified">{T.hiddenHere[lang]}</span>}
      {highlighted && <span className="chip">{T.highlighted[lang]}</span>}
      {also.length > 0 && <span className="chip">{T.also[lang]}{names(also)}</span>}
      {photo.hiddenIn.length > 0 && <span className="chip">{T.hidden[lang]}{names(photo.hiddenIn)}</span>}
    </p>
  );
}
