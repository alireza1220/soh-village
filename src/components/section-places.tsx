"use client";
// Places (cards) admins added to a section: shown like the cards written in the code, with Markdown text and photos.
// The card itself, its order and where it shows: src/components/arrange/page.tsx.
import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import "@/styles/pages.css";
import "@/styles/admin.css";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { LongText } from "@/components/long-text";
import { errorText } from "@/lib/api-errors";
import { useCardDraft } from "./arrange/card-drafts";
import type { Locale } from "@/lib/i18n";
import { personKey } from "@/lib/people-cards";
import { sourceLabel } from "@/lib/source-label";
import { SitePhotoUpload } from "./site-photo-upload";
import { placeText, placeTitle, SITE_PLACE_LIMITS, type SitePlace } from "@/lib/site-places";
import { reloadSitePhotos } from "@/lib/use-site-photos";
import { reloadSitePlaces } from "@/lib/use-site-places";
import { CardPhotos } from "./card-photos";

const T = {
  person: { fa: "افزودن چهره (مدیر)", en: "Add a person (admin)" },
  biography: { fa: "ویرایش نام و زندگی‌نامه", en: "Edit name and biography" },
  portrait: { fa: "افزودن عکس و توضیح", en: "Add photos and captions" },
  bioHint: { fa: "می‌توانید زندگی‌نامه را با بندها، فهرست و پیوند بنویسید. برای افزودن عکس، نخست کارت را ذخیره کنید.", en: "Use paragraphs, lists and links in the biography. Save a new card before adding photos." },
  add: { fa: "افزودن جای تازه (مدیر)", en: "Add a place (admin)" },
  edit: { fa: "ویرایش (مدیر)", en: "Edit (admin)" },
  del: { fa: "حذف کل این جا (همه‌ی متن و عکس‌ها)", en: "Delete the WHOLE place (text and all photos)" },
  danger: { fa: "حذف کل کارت", en: "Delete the whole card" },
  delTitle: { fa: "این جا حذف شود؟", en: "Delete this place?" },
  delText: { fa: "جا با همه‌ی عکس‌ها و توضیح‌هایش برای همیشه حذف می‌شود (عکس‌ها از صفحه‌های دیگر هم پاک می‌شوند) و برگشتی ندارد.", en: "The place is deleted for good with all its photos and notes (the photos also go from any other page that shows them). It cannot be undone." },
  delGo: { fa: "بله، حذف کن", en: "Yes, delete" },
  titleFa: { fa: "نام (فارسی)", en: "Name (Persian)" },
  titleEn: { fa: "نام (انگلیسی)", en: "Name (English)" },
  textFa: { fa: "توضیح (فارسی)", en: "Description (Persian)" },
  textEn: { fa: "توضیح (انگلیسی)", en: "Description (English)" },
  mdHint: { fa: "توضیح می‌تواند چند خط باشد و مارک‌داون بپذیرد (**پررنگ**، «- فهرست»، [پیوند](https://...)). تا ۵۰٬۰۰۰ حرف. عکس‌ها را بعد از ساختن جا اضافه کنید.", en: "The description can have several lines and use Markdown (**bold**, “- list”, [link](https://...)). Up to 50,000 characters. Add photos after the place is created." },
  source: { fa: "منبع (اختیاری)", en: "Source (optional)" },
  save: { fa: "ذخیره", en: "Save" },
  create: { fa: "ساختن", en: "Create" },
  saving: { fa: "در حال ذخیره…", en: "Saving…" },
  saved: { fa: "ذخیره شد.", en: "Saved." },
  discard: { fa: "کنار گذاشتن تغییرات", en: "Discard changes" },
  titleNeeded: { fa: "حداقل یک نام بنویسید.", en: "Write at least one name." },
} as const;

type Field = "titleFa" | "titleEn" | "textFa" | "textEn" | "source";
type Draft = Partial<Record<Field, { value: string; original: string }>>;

function PlaceForm({ lang, section, place, onDone }: { lang: Locale; section: string; place?: SitePlace; onDone?: () => void }) {
  const uid = useId();
  // An updated public snapshot may arrive after the first HTML. Keep untouched
  // fields tied to the latest record, without overwriting work in progress.
  const [draft, setDraft] = useState<Draft>({});
  const dirty = Object.keys(draft).length > 0;
  const titleFa = draft.titleFa?.value ?? place?.titleFa ?? "";
  const titleEn = draft.titleEn?.value ?? place?.titleEn ?? "";
  const textFa = draft.textFa?.value ?? place?.textFa ?? "";
  const textEn = draft.textEn?.value ?? place?.textEn ?? "";
  const source = draft.source?.value ?? place?.source ?? "";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const router = useRouter();

  useCardDraft(dirty, busy);

  const edit = (field: Field, value: string) => {
    setOk(""); setErr("");
    const current = place?.[field] ?? "";
    const next = { ...draft };
    if (value === current) delete next[field];
    else next[field] = { value, original: draft[field]?.original ?? current };
    setDraft(next);
  };
  const discard = () => {
    setDraft({}); setErr(""); setOk("");
    reloadSitePlaces();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(""); setOk("");
    if (!titleFa.trim() && !titleEn.trim()) { setErr(T.titleNeeded[lang]); return; }
    setBusy(true);
    const entries = Object.entries(draft);
    const fields = Object.fromEntries(entries.map(([k, v]) => [k, v.value]));
    const expected = Object.fromEntries(entries.map(([k, v]) => [k, v.original]));
    const key = place && personKey(place.id);
    const action = key ? { action: "save-person", key, expected } : place ? { action: "update", id: place.id, expected } : { action: "create", section };
    const r = await adminCall("site-places", { ...action, fields });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "edit_conflict") reloadSitePlaces();
      setErr(errorText(r.error, lang));
      return;
    }
    setOk(T.saved[lang]);
    setDraft({});
    reloadSitePlaces(r.data.place as SitePlace);
    router.refresh();
    onDone?.();
  };

  return (
    <form className="pg-add__form adm" onSubmit={submit} noValidate>
      <div className="field">
        <label className="label" htmlFor={`${uid}-tf`}>{T.titleFa[lang]}</label>
        <input id={`${uid}-tf`} className="input" type="text" lang="fa" dir="rtl" maxLength={SITE_PLACE_LIMITS.title} value={titleFa} onChange={(e) => edit("titleFa", e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-te`}>{T.titleEn[lang]}</label>
        <input id={`${uid}-te`} className="input" type="text" lang="en" dir="ltr" maxLength={SITE_PLACE_LIMITS.title} value={titleEn} onChange={(e) => edit("titleEn", e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-xf`}>{T.textFa[lang]}</label>
        <textarea id={`${uid}-xf`} className="textarea" rows={5} lang="fa" dir="rtl" maxLength={SITE_PLACE_LIMITS.text} aria-describedby={`${uid}-md`} value={textFa} onChange={(e) => edit("textFa", e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-xe`}>{T.textEn[lang]}</label>
        <textarea id={`${uid}-xe`} className="textarea" rows={5} lang="en" dir="ltr" maxLength={SITE_PLACE_LIMITS.text} aria-describedby={`${uid}-md`} value={textEn} onChange={(e) => edit("textEn", e.target.value)} disabled={busy} />
      </div>
      <p id={`${uid}-md`} className="field-hint">{(section === "people" ? T.bioHint : T.mdHint)[lang]}</p>
      <div className="field">
        <label className="label" htmlFor={`${uid}-so`}>{T.source[lang]}</label>
        <input id={`${uid}-so`} className="input" type="text" dir="auto" maxLength={SITE_PLACE_LIMITS.source} value={source} onChange={(e) => edit("source", e.target.value)} disabled={busy} />
      </div>
      <button type="submit" className="btn btn--primary" disabled={busy || (!!place && !dirty)}>{busy ? T.saving[lang] : place ? T.save[lang] : T.create[lang]}</button>
      {place && dirty && <button type="button" className="btn" disabled={busy} onClick={discard}>{T.discard[lang]}</button>}
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
    </form>
  );
}

/** The content of an admin place inside its card. */
export function PlaceBody({ place, lang, cardKey }: { place: SitePlace; lang: Locale; cardKey: string }) {
  const text = placeText(place, lang);
  return (
    <>
      <h3 className="pg-card__title" dir="auto">{placeTitle(place, lang)}
        {place.section === "people" && lang === "en" && place.titleFa && place.titleEn &&
          <span className="pg-card__fa" dir="rtl" lang="fa">{place.titleFa}</span>}
      </h3>
      {text && <div className="pg-card__text"><LongText text={text} lang={lang} /></div>}
      {place.source && (
        <p className="pg-card__foot">
          {personKey(place.id) ? sourceLabel(place.source, lang) : place.source}
        </p>
      )}
      <CardPhotos section={place.section} placeKey={cardKey} upload={place.section !== "people"} lang={lang} />
    </>
  );
}

/** Direct actions on the card, including the four biographies that predate the editor. */
export function PeopleTools({ place, lang, cardKey }: { place: SitePlace; lang: Locale; cardKey: string }) {
  return (
    <div className="pg-person-tools" role="group" aria-label={placeTitle(place, lang)}>
      <details className="pg-add">
        <summary>{T.biography[lang]}<span className="sr-only"> {placeTitle(place, lang)}</span></summary>
        <PlaceForm lang={lang} section="people" place={place} />
      </details>
      <SitePhotoUpload lang={lang} section="people" placeKey={cardKey} label={T.portrait[lang]} />
    </div>
  );
}

/** Edit and delete of one admin place (there is one row: it changes on every page that shows it). */
export function PlaceAdmin({ place, lang }: { place: SitePlace; lang: Locale }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  useCardDraft(false, busy);
  const [err, setErr] = useState("");
  const router = useRouter();
  const remove = async () => {
    setBusy(true); setErr("");
    const r = await adminCall("site-places", { action: "delete", id: place.id });
    setBusy(false); setAsk(false);
    if (r.ok || r.error === "not_found") { reloadSitePlaces(place.id); reloadSitePhotos(); router.refresh(); } else setErr(errorText(r.error, lang));
  };
  return (
    <>
      {place.section !== "people" && <details className="pg-add">
        <summary>{T.edit[lang]}</summary>
        <PlaceForm lang={lang} section={place.section} place={place} />
      </details>}
      <div className="pg-danger">
        <span className="pg-danger__label">{T.danger[lang]}</span>
        <button type="button" className="btn btn--quiet-danger" onClick={() => setAsk(true)}>{T.del[lang]}</button>
      </div>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <ConfirmDialog lang={lang} open={ask} title={T.delTitle[lang]} text={T.delText[lang]} confirmLabel={T.delGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(false)} />
    </>
  );
}

/** The "Add a place" form (shown to admins under "More places"). */
export function AddPlace({ section, lang }: { section: string; lang: Locale }) {
  return (
    <details className="pg-add pg-add--place">
      <summary>{(section === "people" ? T.person : T.add)[lang]}</summary>
      <PlaceForm lang={lang} section={section} />
    </details>
  );
}
