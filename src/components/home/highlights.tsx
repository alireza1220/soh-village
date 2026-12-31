"use client";
// Home page: the uploaded photos and the cards an admin ticked for "Home page (highlighted)". Renders nothing when there are none.
import "@/styles/pages.css";
import { useHomeCards } from "@/components/arrange/page";
import { MoveButtons, useLayoutSave } from "@/components/arrange/tools";
import { PhotoSet } from "@/components/photo-set";
import type { Locale } from "@/lib/i18n";
import { applyOrder, cardPhotoAllowed, isOnPage, swapped } from "@/lib/site-layout";
import { eventPhotos, groupKey, groupSitePhotos, HOME_PLACE, showsIn } from "@/lib/site-photos";
import { useProfile } from "@/lib/use-profile";
import { useCardScope } from "@/lib/use-site-layout";
import { useSitePhotos } from "@/lib/use-site-photos";

const LIST = `photos|${HOME_PLACE}/_photos`;

export function HomeHighlights({ lang }: { lang: Locale }) {
  const admin = useProfile().profile?.role === "admin";
  const all = useSitePhotos();
  const save = useLayoutSave(lang);
  const cards = useHomeCards(lang);
  const blocks = useCardScope()?.blocks;
  // Card photos belong in the card above the grid, even when separately ticked for Home.
  const mine = all.filter((p) => {
    if (!showsIn(p, HOME_PLACE)) return false;
    if (!p.placeKey) return true;
    if (isOnPage(save.layout, p.placeKey, p.section, HOME_PLACE)) return false;
    return admin || cardPhotoAllowed(save.layout, p.placeKey, p.section, HOME_PLACE, blocks?.[p.placeKey]);
  });
  const sets = applyOrder(groupSitePhotos(mine), (s) => groupKey(s[0]), save.layout.orders[LIST]);
  if (sets.length === 0 && cards.count === 0) return null;
  const move = (i: number, j: number) => (j < 0 || j >= sets.length ? null : () => void save.order({ [LIST]: swapped(sets.map((s) => groupKey(s[0])), i, j) }));
  return (
    <section className="section section--tight pg-photos" aria-labelledby="hm-highlights-title">
      <div className="wrap">
        <h2 id="hm-highlights-title" className="eyebrow pg-eyebrow">{lang === "fa" ? "برگزیده‌ها" : "Highlights"}</h2>
        {cards.node && <div className="pg-highlight-cards">{cards.node}</div>}
        {sets.length > 0 && (
          <ul className="pg-photos__grid">
            {sets.map((set, i) => (
              <li key={groupKey(set[0])} className="pg-up-li">
                <PhotoSet set={set} event={eventPhotos(all, set[0])} lang={lang} admin={admin} place={HOME_PLACE} zoom />
                {admin && sets.length > 1 && <div className="pg-tools"><MoveButtons photo lang={lang} name={`${lang === "fa" ? "عکس" : "Photo"} ${i + 1}`} up={move(i, i - 1)} down={move(i, i + 1)} /></div>}
              </li>
            ))}
          </ul>
        )}
        {save.err && <p className="adm-msg adm-msg--bad" role="alert">{save.err}</p>}
      </div>
    </section>
  );
}
