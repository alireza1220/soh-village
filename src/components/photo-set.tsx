"use client";
// One event / place: its photos (angles) in one card with one caption. Used in the Photos band and inside place cards.
// Swipe (or use the arrows) to see the angles. Admins can edit the caption and credit for the whole set, add angles and remove a photo.
import { useState, type ReactNode } from "react";
import "@/styles/pages.css";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { LongText } from "@/components/long-text";
import { errorText } from "@/lib/api-errors";
import type { Locale } from "@/lib/i18n";
import { categorisedSets } from "@/lib/site-layout";
import { groupKey, showsIn, type SitePhoto } from "@/lib/site-photos";
import { useSiteLayout } from "@/lib/use-site-layout";
import { reloadSitePhotos, sitePhotoAsPhoto } from "@/lib/use-site-photos";
import { CardDrafts, useCardDraft, useSaving } from "./arrange/card-drafts";
import { Credit } from "./credit";
import { PhotoFrame } from "./photo-frame";
import { PhotoPlaceMarks } from "./photo-place-marks";
import { PhotoSlider } from "./photo-slider";
import { PhotoZoom } from "./photo-zoom";
import { SitePhotoEdit } from "./site-photo-edit";
import { SitePhotoUpload } from "./site-photo-upload";

const T = {
  angles: { fa: "افزودن عکس‌های بیشتر از همین رویداد (مدیر)", en: "Add more photos of this event (admin)" },
  setLabel: { fa: "عکس‌های این رویداد", en: "Photos of this event" },
  more: {
    fa: (k: number) => `${k.toLocaleString("fa-IR")} عکس دیگرِ این رویداد در این‌جا نمایش داده نمی‌شود`,
    en: (k: number) => (k === 1 ? "1 more photo of this event is not shown here" : `${k} more photos of this event are not shown here`),
  },
  nth: { fa: "عکس", en: "Photo" },
  of: { fa: "از", en: "of" },
  remove: { fa: "برداشتن عکس", en: "Remove photo" },
  removeThis: { fa: "برداشتن فقط این عکس", en: "Remove only this photo" },
  rmTitle: { fa: "این عکس برداشته شود؟", en: "Remove this photo?" },
  removeAll: { fa: "حذف عکس از همه‌جا", en: "Delete photo everywhere" },
  rmText: { fa: "عکس از همه‌ی صفحه‌هایی که در آن‌ها دیده می‌شود و از فضای ذخیره پاک می‌شود و برگشتی ندارد. اگر فقط می‌خواهید در یک صفحه نباشد، در «نمایش این عکس در» تیک همان صفحه را بردارید؛ و اگر فقط می‌خواهید زیر یک عنوان نباشد، «برداشتن از این دسته» را بزنید.", en: "The photo is deleted EVERYWHERE: from every page that shows it and from storage. It cannot be undone. To remove it from one page only, untick that page under “Show this picture in”; to take it out from under one heading only, use “Remove from this category”." },
  rmGo: { fa: "بله، بردار", en: "Yes, remove" },
};

type PhotoSetProps = { set: SitePhoto[]; /** all photos of this event, also those this page does not show */ event: SitePhoto[]; lang: Locale; admin: boolean; /** the page it is shown on: a section slug or "home" */ place: string; /** offer the full-screen view */ zoom?: boolean; /** shown under a category heading: the category puts it on this page */ category?: boolean };

/** Moving a set between categories remounts all its editors, including other angles. */
export function PhotoSet({ children, ...props }: PhotoSetProps & { children?: ReactNode }) {
  return <CardDrafts><PhotoSetBody {...props} />{children}</CardDrafts>;
}

function PhotoSetBody({ set, event, lang, admin, place, zoom, category }: PhotoSetProps) {
  const [pick, setPick] = useState(0);
  const [ask, setAsk] = useState<SitePhoto | null>(null);
  const [busy, setBusy] = useState(false);
  useCardDraft(false, busy);
  const saving = useSaving();
  const [err, setErr] = useState("");
  const layout = useSiteLayout();
  const idx = Math.max(0, Math.min(pick, set.length - 1));
  if (pick > idx && set.length) setPick(idx); // the last photo was removed: stay on its neighbour, also when more arrive later
  const cur = set[idx];
  const photos = set.map((sp) => sitePhotoAsPhoto(sp));
  const p = photos[idx];
  if (!p) return null;
  const n = set.length;
  // the whole event: "all photos of this event" and new angles are about it, not only about what is on this page
  const total = Math.max(n, event.length);
  const elsewhere = total - n;
  // shown here from another section, also shown somewhere else, or under a category heading: deleting reaches further than this spot
  const shared = cur.section !== place || cur.alsoIn.some((x) => showsIn(cur, x)) || categorisedSets(layout).has(groupKey(cur));
  const label = (i: number) => `${T.nth[lang]} ${i + 1} ${T.of[lang]} ${n}`;

  const remove = async () => {
    if (!ask) return;
    setBusy(true); setErr("");
    const r = await adminCall("site-photos", { action: "delete", id: ask.id });
    setBusy(false); setAsk(null);
    if (r.ok || r.error === "not_found") reloadSitePhotos();
    else setErr(errorText(r.error, lang));
  };

  return (
    <div className="pg-up">
      <ul className="pg-photos__sub">
        <li className="pg-shot">
          <figure className="m-0">
            <PhotoSlider
              lang={lang}
              keys={set.map((sp) => sp.id)}
              index={idx}
              onIndex={setPick}
              label={T.setLabel[lang]}
              render={(i, near) => {
                const ph = photos[i];
                if (!near || !ph) return <span className="pf" />;
                const src = ph.url ?? `/photos/${ph.file}`;
                const alt = n > 1 ? `${ph.alt[lang]} (${label(i)})` : ph.alt[lang];
                const frame = <PhotoFrame src={src} alt={alt} />;
                return zoom ? <PhotoZoom lang={lang} src={src} alt={alt}>{frame}</PhotoZoom> : frame;
              }}
            />
            <figcaption className="pg-shot__body">
              {p.caption[lang] && <div className="pg-shot__caption"><LongText key={cur.id} text={p.caption[lang]} lang={lang} /></div>}
              <Credit p={p} lang={lang} />
            </figcaption>
          </figure>
        </li>
      </ul>
      {admin && <PhotoPlaceMarks lang={lang} photo={cur} place={place} category={category} />}
      {admin && elsewhere > 0 && <p className="pg-marks"><span className="chip">{T.more[lang](elsewhere)}</span></p>}
      {admin && <fieldset className="contents" disabled={saving} aria-label={T.setLabel[lang]}>
        {set.map((sp) => (
          // one form per photo, so text typed for one angle is still there after looking at another
          <div key={sp.id} hidden={sp.id !== cur.id}><SitePhotoEdit lang={lang} photo={sp} count={total} /></div>
        ))}
        <SitePhotoUpload lang={lang} section={set[0].section} groupId={(event[0] ?? set[0]).id} label={T.angles[lang]} />
        <button type="button" className="btn btn--quiet-danger pg-up__rm" onClick={() => setAsk(cur)}>{shared ? T.removeAll[lang] : total > 1 ? T.removeThis[lang] : T.remove[lang]}</button>
      </fieldset>}
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <ConfirmDialog lang={lang} open={!!ask} title={T.rmTitle[lang]} text={T.rmText[lang]} confirmLabel={T.rmGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </div>
  );
}
