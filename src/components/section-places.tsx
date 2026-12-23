"use client";
// Places (cards) admins added to a section: shown like the cards written in the code, with Markdown text and photos.
// Admins also get "Add a place" and, on each place, edit and delete.
import { useId, useState, type FormEvent } from "react";
import "@/styles/pages.css";
import "@/styles/admin.css";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { LongText } from "@/components/long-text";
import { errorText } from "@/lib/api-errors";
import type { Locale } from "@/lib/i18n";
import { placeKeyOf } from "@/lib/place-keys";
import { PLACE_STATUSES, placeText, placeTitle, SITE_PLACE_LIMITS, type SitePlace } from "@/lib/site-places";
import type { Status } from "@/lib/site";
import { useProfile } from "@/lib/use-profile";
import { reloadSitePhotos } from "@/lib/use-site-photos";
import { reloadSitePlaces, useSitePlaces } from "@/lib/use-site-places";
import { CardPhotos } from "./card-photos";

const T = {
  eyebrow: { fa: "جاهای دیگر", en: "More places" },
  add: { fa: "افزودن جای تازه (مدیر)", en: "Add a place (admin)" },
  edit: { fa: "ویرایش (مدیر)", en: "Edit (admin)" },
  del: { fa: "حذف کل این جا (همه‌ی متن و عکس‌ها)", en: "Delete the WHOLE place (text and all photos)" },
  danger: { fa: "حذف کل کارت", en: "Delete the whole card" },
  delTitle: { fa: "این جا حذف شود؟", en: "Delete this place?" },
  delText: { fa: "جا با همه‌ی عکس‌ها و توضیح‌هایش برای همیشه حذف می‌شود و برگشتی ندارد.", en: "The place is deleted for good with all its photos and notes. It cannot be undone." },
  delGo: { fa: "بله، حذف کن", en: "Yes, delete" },
  titleFa: { fa: "نام (فارسی)", en: "Name (Persian)" },
  titleEn: { fa: "نام (انگلیسی)", en: "Name (English)" },
  textFa: { fa: "توضیح (فارسی)", en: "Description (Persian)" },
  textEn: { fa: "توضیح (انگلیسی)", en: "Description (English)" },
  mdHint: { fa: "توضیح می‌تواند چند خط باشد و مارک‌داون بپذیرد (**پررنگ**، «- فهرست»، [پیوند](https://...)). تا ۵۰٬۰۰۰ حرف. عکس‌ها را بعد از ساختن جا اضافه کنید.", en: "The description can have several lines and use Markdown (**bold**, “- list”, [link](https://...)). Up to 50,000 characters. Add photos after the place is created." },
  status: { fa: "اعتبار", en: "Status" },
  none: { fa: "بدون برچسب", en: "No label" },
  source: { fa: "منبع (اختیاری)", en: "Source (optional)" },
  save: { fa: "ذخیره", en: "Save" },
  create: { fa: "ساختن", en: "Create" },
  saving: { fa: "در حال ذخیره…", en: "Saving…" },
  saved: { fa: "ذخیره شد.", en: "Saved." },
  titleNeeded: { fa: "حداقل یک نام بنویسید.", en: "Write at least one name." },
} as const;
const STATUS: Record<Status, { fa: string; en: string }> = {
  reported: { fa: "گزارش‌شده", en: "reported" },
  unverified: { fa: "تأییدنشده", en: "unverified" },
  family: { fa: "از خانواده", en: "from family" },
};

function PlaceForm({ lang, section, place, onDone }: { lang: Locale; section: string; place?: SitePlace; onDone?: () => void }) {
  const uid = useId();
  const [titleFa, setTitleFa] = useState(place?.titleFa ?? "");
  const [titleEn, setTitleEn] = useState(place?.titleEn ?? "");
  const [textFa, setTextFa] = useState(place?.textFa ?? "");
  const [textEn, setTextEn] = useState(place?.textEn ?? "");
  const [status, setStatus] = useState<string>(place?.status ?? "");
  const [source, setSource] = useState(place?.source ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(""); setOk("");
    if (!titleFa.trim() && !titleEn.trim()) { setErr(T.titleNeeded[lang]); return; }
    setBusy(true);
    const fields = { titleFa, titleEn, textFa, textEn, status: status || null, source };
    const r = await adminCall("site-places", place ? { action: "update", id: place.id, fields } : { action: "create", section, fields });
    setBusy(false);
    if (!r.ok) { setErr(errorText(r.error, lang)); return; }
    setOk(T.saved[lang]);
    if (!place) { setTitleFa(""); setTitleEn(""); setTextFa(""); setTextEn(""); setStatus(""); setSource(""); }
    reloadSitePlaces();
    onDone?.();
  };

  return (
    <form className="pg-add__form adm" onSubmit={submit} noValidate>
      <div className="field">
        <label className="label" htmlFor={`${uid}-tf`}>{T.titleFa[lang]}</label>
        <input id={`${uid}-tf`} className="input" type="text" lang="fa" dir="rtl" maxLength={SITE_PLACE_LIMITS.title} value={titleFa} onChange={(e) => setTitleFa(e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-te`}>{T.titleEn[lang]}</label>
        <input id={`${uid}-te`} className="input" type="text" lang="en" dir="ltr" maxLength={SITE_PLACE_LIMITS.title} value={titleEn} onChange={(e) => setTitleEn(e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-xf`}>{T.textFa[lang]}</label>
        <textarea id={`${uid}-xf`} className="textarea" rows={5} lang="fa" dir="rtl" maxLength={SITE_PLACE_LIMITS.text} aria-describedby={`${uid}-md`} value={textFa} onChange={(e) => setTextFa(e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-xe`}>{T.textEn[lang]}</label>
        <textarea id={`${uid}-xe`} className="textarea" rows={5} lang="en" dir="ltr" maxLength={SITE_PLACE_LIMITS.text} aria-describedby={`${uid}-md`} value={textEn} onChange={(e) => setTextEn(e.target.value)} disabled={busy} />
      </div>
      <p id={`${uid}-md`} className="field-hint">{T.mdHint[lang]}</p>
      <div className="field">
        <label className="label" htmlFor={`${uid}-st`}>{T.status[lang]}</label>
        <select id={`${uid}-st`} className="select" value={status} onChange={(e) => setStatus(e.target.value)} disabled={busy}>
          <option value="">{T.none[lang]}</option>
          {PLACE_STATUSES.map((s) => <option key={s} value={s}>{STATUS[s][lang]}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-so`}>{T.source[lang]}</label>
        <input id={`${uid}-so`} className="input" type="text" dir="auto" maxLength={SITE_PLACE_LIMITS.source} value={source} onChange={(e) => setSource(e.target.value)} disabled={busy} />
      </div>
      <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? T.saving[lang] : place ? T.save[lang] : T.create[lang]}</button>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
    </form>
  );
}

function PlaceCard({ place, lang, admin }: { place: SitePlace; lang: Locale; admin: boolean }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const remove = async () => {
    setBusy(true); setErr("");
    const r = await adminCall("site-places", { action: "delete", id: place.id });
    setBusy(false); setAsk(false);
    if (r.ok || r.error === "not_found") { reloadSitePlaces(); reloadSitePhotos(); } else setErr(errorText(r.error, lang));
  };
  const text = placeText(place, lang);
  return (
    <article className="pg-card" id={`place-${place.id}`}>
      <h3 className="pg-card__title" dir="auto">{placeTitle(place, lang)}</h3>
      {text && <div className="pg-card__text"><LongText text={text} lang={lang} limit={900} /></div>}
      {(place.status || place.source) && (
        <p className="pg-card__foot">
          {place.status && <span className={`chip chip-${place.status}`}>{STATUS[place.status][lang]}</span>}
          {place.source}
        </p>
      )}
      <CardPhotos section={place.section} placeKey={placeKeyOf(place.id)} lang={lang} />
      {admin && (
        <details className="pg-add">
          <summary>{T.edit[lang]}</summary>
          <PlaceForm lang={lang} section={place.section} place={place} />
        </details>
      )}
      {admin && (
        <div className="pg-danger">
          <span className="pg-danger__label">{T.danger[lang]}</span>
          <button type="button" className="btn btn--quiet-danger" onClick={() => setAsk(true)}>{T.del[lang]}</button>
        </div>
      )}
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <ConfirmDialog lang={lang} open={ask} title={T.delTitle[lang]} text={T.delText[lang]} confirmLabel={T.delGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(false)} />
    </article>
  );
}

/** Places of a section that admins added, then (for admins) the "Add a place" form. Renders nothing for visitors when there are none. */
export function SectionPlaces({ section, lang }: { section: string; lang: Locale }) {
  const admin = useProfile().profile?.role === "admin";
  const places = useSitePlaces().filter((p) => p.section === section);
  if (places.length === 0 && !admin) return null;
  return (
    <section className="pg-places" aria-label={T.eyebrow[lang]}>
      {places.length > 0 && <p className="eyebrow pg-eyebrow">{T.eyebrow[lang]}</p>}
      <div className="pg-cards">
        {places.map((p) => <PlaceCard key={p.id} place={p} lang={lang} admin={admin} />)}
      </div>
      {admin && (
        <details className="pg-add pg-add--place">
          <summary>{T.add[lang]}</summary>
          <PlaceForm lang={lang} section={section} />
        </details>
      )}
    </section>
  );
}
