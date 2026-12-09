"use client";
import Image from "next/image";
import { useState, type CSSProperties } from "react";
import "@/styles/pages.css";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { errorText } from "@/lib/api-errors";
import type { Locale } from "@/lib/i18n";
import type { Photo, Shot } from "@/lib/photos";
import { groupSitePhotos, type SitePhoto } from "@/lib/site-photos";
import { reloadSitePhotos, sitePhotoAsPhoto, useSitePhotos } from "@/lib/use-site-photos";
import { useProfile } from "@/lib/use-profile";
import { Markdown } from "@/components/markdown";
import { Credit } from "./credit";
import { SitePhotoEdit } from "./site-photo-edit";
import { SitePhotoUpload } from "./site-photo-upload";

const T = {
  title: { fa: "عکس‌ها", en: "Photos" },
  needed: { fa: "عکس لازم است: ", en: "Photo needed: " },
  remove: { fa: "برداشتن عکس", en: "Remove photo" },
  rmTitle: { fa: "این عکس برداشته شود؟", en: "Remove this photo?" },
  rmText: { fa: "عکس از سایت و از فضای ذخیره پاک می‌شود و برگشتی ندارد.", en: "The photo is deleted from the site and from storage. It cannot be undone." },
  rmGo: { fa: "بله، بردار", en: "Yes, remove" },
  forThis: { fa: "بارگذاری عکس برای این جعبه (مدیر)", en: "Upload a photo for this box (admin)" },
  another: { fa: "افزودن عکس دیگر (مدیر)", en: "Add another photo (admin)" },
  angles: { fa: "افزودن عکس‌های بیشتر از همین رویداد (مدیر)", en: "Add more photos of this event (admin)" },
  setLabel: { fa: "عکس‌های این رویداد", en: "Photos of this event" },
  nth: { fa: "عکس", en: "Photo" },
  of: { fa: "از", en: "of" },
  removeThis: { fa: "برداشتن این عکس", en: "Remove this photo" },
};

function StaticCard({ p, lang }: { p: Photo; lang: Locale }) {
  return (
    <li className="pg-shot">
      <figure className="m-0">
        <div className="media" style={{ "--ar": "4 / 3" } as CSSProperties}>
          <Image src={p.url ?? `/photos/${p.file}`} unoptimized={!!p.url} alt={p.alt[lang]} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px" />
        </div>
        <figcaption className="pg-shot__body">
          {p.url ? <div className="pg-shot__caption"><Markdown text={p.caption[lang]} lang={lang} className="md--caption" /></div> : <span className="pg-shot__caption">{p.caption[lang]}</span>}
          <Credit p={p} lang={lang} />
        </figcaption>
      </figure>
    </li>
  );
}

/** One event: its photos (angles) in one card with one caption. Pick an angle with the thumbnails; admins can add angles and edit the caption for the whole set. */
function PhotoSet({ set, lang, admin, section, onRemove }: { set: SitePhoto[]; lang: Locale; admin: boolean; section: string; onRemove: (p: SitePhoto) => void }) {
  const [pick, setPick] = useState(0);
  const idx = Math.min(pick, set.length - 1);
  const cur = set[idx];
  const photos = set.map((sp) => sitePhotoAsPhoto(sp));
  const p = photos[idx];
  if (!p) return null;
  const n = set.length;
  const label = (i: number) => `${T.nth[lang]} ${i + 1} ${T.of[lang]} ${n}`;
  return (
    <div className="pg-up">
      <ul className="pg-photos__sub">
        <li className="pg-shot">
          <figure className="m-0">
            <div className="media" style={{ "--ar": "4 / 3" } as CSSProperties}>
              <Image key={cur.id} src={p.url ?? `/photos/${p.file}`} unoptimized={!!p.url} alt={n > 1 ? `${p.alt[lang]} (${label(idx)})` : p.alt[lang]} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px" />
            </div>
            {n > 1 && (
              <ul className="pg-set__thumbs" aria-label={T.setLabel[lang]}>
                {set.map((sp, i) => (
                  <li key={sp.id}>
                    <button type="button" className="pg-set__thumb" aria-pressed={i === idx} aria-label={label(i)} onClick={() => setPick(i)}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- small public storage image */}
                      <img src={photos[i]?.url} alt="" width={56} height={42} loading="lazy" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <figcaption className="pg-shot__body">
              <div className="pg-shot__caption"><Markdown text={p.caption[lang]} lang={lang} className="md--caption" /></div>
              <Credit p={p} lang={lang} />
            </figcaption>
          </figure>
        </li>
      </ul>
      {admin && <SitePhotoEdit lang={lang} photo={set[0]} />}
      {admin && <SitePhotoUpload lang={lang} section={section} groupId={set[0].id} label={T.angles[lang]} />}
      {admin && <button type="button" className="btn btn--quiet-danger pg-up__rm" onClick={() => onRemove(cur)}>{n > 1 ? T.removeThis[lang] : T.remove[lang]}</button>}
    </div>
  );
}

/** Photos of a section: the ones in the code, the ones admins uploaded (they fill the "photo needed" boxes first), then admin tools. */
export function SectionPhotos({ section, lang, have, needed }: { section: string; lang: Locale; have: Photo[]; needed: Shot[] }) {
  const prof = useProfile();
  const admin = prof.profile?.role === "admin";
  const uploaded = useSitePhotos().filter((p) => p.section === section);
  const [ask, setAsk] = useState<SitePhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const remove = async () => {
    if (!ask) return;
    setBusy(true); setErr("");
    const r = await adminCall("site-photos", { action: "delete", id: ask.id });
    setBusy(false); setAsk(null);
    if (r.ok || r.error === "not_found") reloadSitePhotos();
    else setErr(errorText(r.error, lang));
  };
  const boxes = needed.map((s) => ({ s, mine: groupSitePhotos(uploaded.filter((u) => u.shotId === s.id)) }));
  const extras = groupSitePhotos(uploaded.filter((u) => !u.shotId || !needed.some((s) => s.id === u.shotId)));
  const stillNeeded = boxes.filter((b) => b.mine.length === 0);
  if (have.length === 0 && uploaded.length === 0 && stillNeeded.length === 0 && !admin) return null;

  return (
    <section className="section section--mist section--tight pg-photos" aria-labelledby="pg-photos-title">
      <div className="wrap">
        <h2 id="pg-photos-title" className="eyebrow pg-eyebrow">{T.title[lang]}</h2>
        <ul className="pg-photos__grid">
          {have.map((p) => <StaticCard key={p.file} p={p} lang={lang} />)}
          {boxes.map(({ s, mine }) =>
            mine.length > 0 ? mine.map((set) => <li key={set[0].groupId ?? set[0].id} className="pg-up-li"><PhotoSet set={set} lang={lang} admin={admin} section={section} onRemove={setAsk} /></li>) : (
              <li key={s.id} className="pg-needed">
                <b className="pg-needed__title">{T.needed[lang]}{s.title[lang]}</b>
                <span className="pg-needed__detail">{s.detail[lang]}</span>
                {admin && <SitePhotoUpload lang={lang} section={section} shotId={s.id} label={T.forThis[lang]} />}
              </li>
            ))}
          {extras.map((set) => <li key={set[0].groupId ?? set[0].id} className="pg-up-li"><PhotoSet set={set} lang={lang} admin={admin} section={section} onRemove={setAsk} /></li>)}
          {admin && (
            <li className="pg-needed pg-needed--add">
              <SitePhotoUpload lang={lang} section={section} label={T.another[lang]} />
            </li>
          )}
        </ul>
        {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      </div>
      <ConfirmDialog lang={lang} open={!!ask} title={T.rmTitle[lang]} text={T.rmText[lang]} confirmLabel={T.rmGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </section>
  );
}
