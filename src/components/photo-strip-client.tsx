"use client";
import Image from "next/image";
import { useState, type CSSProperties } from "react";
import "@/styles/pages.css";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { errorText } from "@/lib/api-errors";
import type { Locale } from "@/lib/i18n";
import type { Photo, Shot } from "@/lib/photos";
import type { SitePhoto } from "@/lib/site-photos";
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
  const card = (sp: SitePhoto) => {
    const p = sitePhotoAsPhoto(sp);
    if (!p) return null;
    return (
      <div key={sp.id} className="pg-up">
        <ul className="pg-photos__sub"><StaticCard p={p} lang={lang} /></ul>
        {admin && <SitePhotoEdit lang={lang} photo={sp} />}
        {admin && <button type="button" className="btn btn--quiet-danger pg-up__rm" onClick={() => setAsk(sp)}>{T.remove[lang]}</button>}
      </div>
    );
  };

  const boxes = needed.map((s) => ({ s, mine: uploaded.filter((u) => u.shotId === s.id) }));
  const extras = uploaded.filter((u) => !u.shotId || !needed.some((s) => s.id === u.shotId));
  const stillNeeded = boxes.filter((b) => b.mine.length === 0);
  if (have.length === 0 && uploaded.length === 0 && stillNeeded.length === 0 && !admin) return null;

  return (
    <section className="section section--mist section--tight pg-photos" aria-labelledby="pg-photos-title">
      <div className="wrap">
        <h2 id="pg-photos-title" className="eyebrow pg-eyebrow">{T.title[lang]}</h2>
        <ul className="pg-photos__grid">
          {have.map((p) => <StaticCard key={p.file} p={p} lang={lang} />)}
          {boxes.map(({ s, mine }) =>
            mine.length > 0 ? mine.map((u) => <li key={u.id} className="pg-up-li">{card(u)}</li>) : (
              <li key={s.id} className="pg-needed">
                <b className="pg-needed__title">{T.needed[lang]}{s.title[lang]}</b>
                <span className="pg-needed__detail">{s.detail[lang]}</span>
                {admin && <SitePhotoUpload lang={lang} section={section} shotId={s.id} label={T.forThis[lang]} />}
              </li>
            ))}
          {extras.map((u) => <li key={u.id} className="pg-up-li">{card(u)}</li>)}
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
