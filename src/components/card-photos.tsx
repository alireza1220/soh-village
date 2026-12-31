"use client";
// Photos with an explanation inside one place card (a card written in the code, or a place an admin added).
// Visitors see the photo sets of the card; admins also get "Add photos with an explanation".
// A set put under a category of this page shows under that heading instead (one spot per page), as in the Photos band.
import type { Locale } from "@/lib/i18n";
import { eventPhotos, groupKey, groupSitePhotos, showsOnCard } from "@/lib/site-photos";
import { useProfile } from "@/lib/use-profile";
import { useCardScope } from "@/lib/use-site-layout";
import { useSitePhotos } from "@/lib/use-site-photos";
import { PhotoSet } from "./photo-set";
import { MoveButtons, useLayoutSave } from "./arrange/tools";
import { applyOrder, categorisedSets, reordered, swapped } from "@/lib/site-layout";
import { SitePhotoUpload } from "./site-photo-upload";

const T = { add: { fa: "افزودن عکس و توضیح (مدیر)", en: "Add photos with an explanation (admin)" }, photo: { fa: "عکس", en: "Photo" } };

export function CardPhotos({ section, placeKey, lang, upload = true }: { section: string; placeKey: string; lang: Locale; upload?: boolean }) {
  const admin = useProfile().profile?.role === "admin";
  // The page the card is on (its own section, another one it was ticked for, or the home page).
  const scope = useCardScope();
  const page = scope?.page ?? section;
  // Hidden on this page: admins still see it here (marked), so it can be shown again.
  const all = useSitePhotos();
  const save = useLayoutSave(lang);
  const list = `photos|${placeKey}`;
  const categorised = categorisedSets(save.layout, scope?.categories ?? []);
  const here = all.filter((p) => p.placeKey === placeKey && !categorised.has(groupKey(p)) && (admin || showsOnCard(p, page)));
  const sets = applyOrder(groupSitePhotos(here), (s) => groupKey(s[0]), save.layout.orders[list]);
  const move = (i: number, j: number) => (j < 0 || j >= sets.length ? null : () => void save.order({ [list]: reordered(save.layout.orders[list], swapped(sets.map((s) => groupKey(s[0])), i, j)) }));
  if (sets.length === 0 && (!admin || !upload)) return null;
  return (
    <div className="pg-card__photos">
      {sets.map((set, i) => (
        <div key={groupKey(set[0])} className="pg-up">
          <PhotoSet set={set} event={eventPhotos(all, set[0])} lang={lang} admin={admin} place={page} />
          {admin && sets.length > 1 && <div className="pg-tools pg-card-admin"><MoveButtons photo lang={lang} name={`${T.photo[lang]} ${i + 1}`} up={move(i, i - 1)} down={move(i, i + 1)} /></div>}
        </div>
      ))}
      {save.err && <p className="adm-msg adm-msg--bad" role="alert">{save.err}</p>}
      {admin && upload && <div className="pg-card-admin"><SitePhotoUpload lang={lang} section={section} placeKey={placeKey} label={T.add[lang]} /></div>}
    </div>
  );
}
