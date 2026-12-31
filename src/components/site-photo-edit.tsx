"use client";
// Admin-only: change the captions, credit and licence of an uploaded photo (the picture itself stays; remove and upload again to replace it).
import { useId, useState, type FormEvent } from "react";
import type { Locale } from "@/lib/i18n";
import { adminCall } from "@/components/admin/admin-api";
import { errorText } from "@/lib/api-errors";
import { SITE_PHOTO_LIMITS, type SitePhoto } from "@/lib/site-photos";
import { reloadSitePhotos } from "@/lib/use-site-photos";
import { useCardDraft } from "./arrange/card-drafts";
import { SitePhotoPlaces } from "./site-photo-places";
import "@/styles/admin.css";

const T = {
  open: { fa: "ویرایش این عکس: زیرنویس و جای نمایش (مدیر)", en: "Edit this photo: caption and where it shows (admin)" },
  all: { fa: "همین متن برای همه‌ی عکس‌های این رویداد", en: "Apply the same to all photos of this event" },
  capFa: { fa: "زیرنویس (فارسی)", en: "Caption (Persian)" },
  capEn: { fa: "زیرنویس (انگلیسی)", en: "Caption (English)" },
  mdHint: { fa: "زیرنویس می‌تواند چند خط باشد و مارک‌داون بپذیرد: **پررنگ**، *مورب*، «- فهرست»، [پیوند](https://...). تا ۲۰٬۰۰۰ حرف.", en: "A caption can have several lines and use Markdown: **bold**, *italic*, “- list”, [link](https://...). Up to 20,000 characters." },
  credit: { fa: "عکاس / صاحب عکس", en: "Photographer / owner" },
  license: { fa: "مجوز", en: "Licence" },
  save: { fa: "ذخیره", en: "Save" },
  saving: { fa: "در حال ذخیره…", en: "Saving…" },
  saved: { fa: "ذخیره شد.", en: "Saved." },
  discard: { fa: "کنار گذاشتن تغییرات", en: "Discard changes" },
};

export function SitePhotoEdit({ lang, photo, count = 1 }: { lang: Locale; photo: SitePhoto; /** photos in this event; more than one offers "apply to all" */ count?: number }) {
  const uid = useId();
  const [capFa, setCapFa] = useState(photo.captionFa ?? "");
  const [capEn, setCapEn] = useState(photo.captionEn ?? "");
  const [credit, setCredit] = useState(photo.credit);
  const [license, setLicense] = useState(photo.license);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [all, setAll] = useState(false);
  // A successful save supplies the normalized fields before the public list refreshes.
  const [saved, setSaved] = useState(photo);
  const dirty = (count > 1 && all) || capFa !== (saved.captionFa ?? "") || capEn !== (saved.captionEn ?? "") ||
    credit !== saved.credit || license !== saved.license;
  useCardDraft(dirty || busy);
  // When the saved values change (e.g. "apply to all" from another photo), untouched fields follow; typed text is kept.
  const [seen, setSeen] = useState(photo);
  if (seen !== photo) {
    setSeen(photo);
    setSaved(photo);
    if (capFa === (saved.captionFa ?? "")) setCapFa(photo.captionFa ?? "");
    if (capEn === (saved.captionEn ?? "")) setCapEn(photo.captionEn ?? "");
    if (credit === saved.credit) setCredit(photo.credit);
    if (license === saved.license) setLicense(photo.license);
  }

  const reset = (next: SitePhoto) => {
    setSaved(next); setCapFa(next.captionFa ?? ""); setCapEn(next.captionEn ?? "");
    setCredit(next.credit); setLicense(next.license); setAll(false);
    setErr(""); setOk("");
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(""); setOk(""); setBusy(true);
    const r = await adminCall("site-photos", { action: "update", id: photo.id, ...(all ? { scope: "set" } : {}), fields: { captionFa: capFa, captionEn: capEn, credit, license } });
    setBusy(false);
    if (!r.ok) { setErr(errorText(r.error, lang)); return; }
    reset(r.data.photo as SitePhoto);
    setOk(T.saved[lang]);
    reloadSitePhotos();
  };

  return (
    <details className="pg-add">
      <summary>{T.open[lang]}</summary>
      <form className="pg-add__form adm" onSubmit={submit} onChange={() => setOk("")} noValidate>
        <div className="field">
          <label className="label" htmlFor={`${uid}-cf`}>{T.capFa[lang]}</label>
          <textarea id={`${uid}-cf`} className="textarea" rows={4} lang="fa" dir="rtl" maxLength={SITE_PHOTO_LIMITS.caption} aria-describedby={`${uid}-md`} value={capFa} onChange={(e) => setCapFa(e.target.value)} disabled={busy} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-ce`}>{T.capEn[lang]}</label>
          <textarea id={`${uid}-ce`} className="textarea" rows={4} lang="en" dir="ltr" maxLength={SITE_PHOTO_LIMITS.caption} aria-describedby={`${uid}-md`} value={capEn} onChange={(e) => setCapEn(e.target.value)} disabled={busy} />
        </div>
        <p id={`${uid}-md`} className="field-hint">{T.mdHint[lang]}</p>
        <div className="field">
          <label className="label" htmlFor={`${uid}-cr`}>{T.credit[lang]}</label>
          <input id={`${uid}-cr`} className="input" type="text" dir="auto" maxLength={SITE_PHOTO_LIMITS.credit} value={credit} onChange={(e) => setCredit(e.target.value)} disabled={busy} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-li`}>{T.license[lang]}</label>
          <input id={`${uid}-li`} className="input" type="text" dir="auto" maxLength={SITE_PHOTO_LIMITS.license} value={license} onChange={(e) => setLicense(e.target.value)} disabled={busy} />
        </div>
        {count > 1 && <label className="pg-add__own"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} disabled={busy} /> <span>{T.all[lang]}</span></label>}
        <button type="submit" className="btn btn--primary" disabled={busy || !credit.trim() || !license.trim()}>{busy ? T.saving[lang] : T.save[lang]}</button>
        {dirty && <button type="button" className="btn" disabled={busy} onClick={() => reset(saved)}>{T.discard[lang]}</button>}
        {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
        <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
      </form>
      <SitePhotoPlaces lang={lang} photo={photo} count={count} />
    </details>
  );
}
