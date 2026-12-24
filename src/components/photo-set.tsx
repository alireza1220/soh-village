"use client";
// One event / place: its photos (angles) in one card with one caption. Used in the Photos band and inside place cards.
// Swipe (or use the arrows) to see the angles. Admins can edit the caption and credit for the whole set, add angles and remove a photo.
import { useState } from "react";
import "@/styles/pages.css";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { LongText } from "@/components/long-text";
import { errorText } from "@/lib/api-errors";
import type { Locale } from "@/lib/i18n";
import type { SitePhoto } from "@/lib/site-photos";
import { reloadSitePhotos, sitePhotoAsPhoto } from "@/lib/use-site-photos";
import { Credit } from "./credit";
import { PhotoFrame } from "./photo-frame";
import { PhotoSlider } from "./photo-slider";
import { SitePhotoEdit } from "./site-photo-edit";
import { SitePhotoUpload } from "./site-photo-upload";

const T = {
  angles: { fa: "افزودن عکس‌های بیشتر از همین رویداد (مدیر)", en: "Add more photos of this event (admin)" },
  setLabel: { fa: "عکس‌های این رویداد", en: "Photos of this event" },
  nth: { fa: "عکس", en: "Photo" },
  of: { fa: "از", en: "of" },
  remove: { fa: "برداشتن عکس", en: "Remove photo" },
  removeThis: { fa: "برداشتن فقط این عکس", en: "Remove only this photo" },
  rmTitle: { fa: "این عکس برداشته شود؟", en: "Remove this photo?" },
  rmText: { fa: "عکس از سایت و از فضای ذخیره پاک می‌شود و برگشتی ندارد.", en: "The photo is deleted from the site and from storage. It cannot be undone." },
  rmGo: { fa: "بله، بردار", en: "Yes, remove" },
};

export function PhotoSet({ set, lang, admin, section }: { set: SitePhoto[]; lang: Locale; admin: boolean; section: string }) {
  const [pick, setPick] = useState(0);
  const [ask, setAsk] = useState<SitePhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const idx = Math.max(0, Math.min(pick, set.length - 1));
  if (pick > idx && set.length) setPick(idx); // the last photo was removed: stay on its neighbour, also when more arrive later
  const cur = set[idx];
  const photos = set.map((sp) => sitePhotoAsPhoto(sp));
  const p = photos[idx];
  if (!p) return null;
  const n = set.length;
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
                return near && ph ? <PhotoFrame src={ph.url ?? `/photos/${ph.file}`} alt={n > 1 ? `${ph.alt[lang]} (${label(i)})` : ph.alt[lang]} /> : <span className="pf" />;
              }}
            />
            <figcaption className="pg-shot__body">
              {p.caption[lang] && <div className="pg-shot__caption"><LongText key={cur.id} text={p.caption[lang]} lang={lang} /></div>}
              <Credit p={p} lang={lang} />
            </figcaption>
          </figure>
        </li>
      </ul>
      {admin && set.map((sp) => (
        // one form per photo, so text typed for one angle is still there after looking at another
        <div key={sp.id} hidden={sp.id !== cur.id}><SitePhotoEdit lang={lang} photo={sp} count={n} /></div>
      ))}
      {admin && <SitePhotoUpload lang={lang} section={section} groupId={set[0].id} label={T.angles[lang]} />}
      {admin && <button type="button" className="btn btn--quiet-danger pg-up__rm" onClick={() => setAsk(cur)}>{n > 1 ? T.removeThis[lang] : T.remove[lang]}</button>}
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <ConfirmDialog lang={lang} open={!!ask} title={T.rmTitle[lang]} text={T.rmText[lang]} confirmLabel={T.rmGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </div>
  );
}
