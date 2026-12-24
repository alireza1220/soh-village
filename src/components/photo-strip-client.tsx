"use client";

import { useState } from "react";
import "@/styles/pages.css";
import type { Locale } from "@/lib/i18n";
import type { Photo, Shot } from "@/lib/photos";
import { groupSitePhotos } from "@/lib/site-photos";
import { useSitePhotos } from "@/lib/use-site-photos";
import { useProfile } from "@/lib/use-profile";
import { Markdown } from "@/components/markdown";
import { Credit } from "./credit";
import { PhotoFrame } from "./photo-frame";
import { PhotoSet } from "./photo-set";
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
        <PhotoFrame src={p.url ?? `/photos/${p.file}`} optimize={!p.url} alt={p.alt[lang]} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px" />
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
  // The upload form of a "photo needed" box goes away with its first photo, so its errors are kept here.
  const [problems, setProblems] = useState("");
  // Photos that belong to a place card are shown inside that card (and in the gallery), not in this band.
  const uploaded = useSitePhotos().filter((p) => p.section === section && !p.placeKey);

  const boxes = needed.map((s) => ({ s, mine: groupSitePhotos(uploaded.filter((u) => u.shotId === s.id)) }));
  const extras = groupSitePhotos(uploaded.filter((u) => !u.shotId || !needed.some((s) => s.id === u.shotId)));
  const stillNeeded = boxes.filter((b) => b.mine.length === 0);
  if (have.length === 0 && uploaded.length === 0 && stillNeeded.length === 0 && !admin) return null;

  return (
    <section className="section section--mist section--tight pg-photos" aria-labelledby="pg-photos-title">
      <div className="wrap">
        <h2 id="pg-photos-title" className="eyebrow pg-eyebrow">{T.title[lang]}</h2>
        {admin && problems && <p className="adm-msg adm-msg--bad adm-msg--lines" role="alert">{problems}</p>}
        <ul className="pg-photos__grid">
          {have.map((p) => <StaticCard key={p.file} p={p} lang={lang} />)}
          {boxes.map(({ s, mine }) =>
            mine.length > 0 ? mine.map((set) => <li key={set[0].groupId ?? set[0].id} className="pg-up-li"><PhotoSet set={set} lang={lang} admin={admin} section={section} /></li>) : (
              <li key={s.id} className="pg-needed">
                <b className="pg-needed__title">{T.needed[lang]}{s.title[lang]}</b>
                <span className="pg-needed__detail">{s.detail[lang]}</span>
                {admin && <SitePhotoUpload lang={lang} section={section} shotId={s.id} label={T.forThis[lang]} onProblems={setProblems} />}
              </li>
            ))}
          {extras.map((set) => <li key={set[0].groupId ?? set[0].id} className="pg-up-li"><PhotoSet set={set} lang={lang} admin={admin} section={section} /></li>)}
          {admin && (
            <li className="pg-needed pg-needed--add">
              <SitePhotoUpload lang={lang} section={section} label={T.another[lang]} />
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
