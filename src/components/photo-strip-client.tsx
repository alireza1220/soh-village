"use client";

import { useState, type ReactNode } from "react";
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
  wanted: { fa: "عکس‌هایی که لازم داریم", en: "Photos we still need" },
  needed: { fa: "عکس لازم است: ", en: "Photo needed: " },
  remove: { fa: "برداشتن عکس", en: "Remove photo" },
  rmTitle: { fa: "این عکس برداشته شود؟", en: "Remove this photo?" },
  rmText: { fa: "عکس از سایت و از فضای ذخیره پاک می‌شود و برگشتی ندارد.", en: "The photo is deleted from the site and from storage. It cannot be undone." },
  rmGo: { fa: "بله، بردار", en: "Yes, remove" },
  forThis: { fa: "بارگذاری عکس برای این جعبه (مدیر)", en: "Upload a photo for this box (admin)" },
  another: { fa: "افزودن عکس دیگر (مدیر)", en: "Add another photo (admin)" },
  above: { fa: "عکس‌هایی که برای جعبه‌ها فرستاده شده در بخش «عکس‌ها» دیده می‌شود.", en: "Photos sent for these boxes are shown under Photos." },
  see: { fa: "دیدن عکس‌ها", en: "See them" },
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

/**
 * Photos of a section around its content (`children`): above it the real photos (from the code and uploaded by admins,
 * including those that filled a "photo needed" box); below it the boxes still waiting for a photo, and the admin tools.
 * `after`: the real photos come below the content too, so the page opens with its text.
 */
export function SectionPhotos({ section, lang, have, needed, after, children }: { section: string; lang: Locale; have: Photo[]; needed: Shot[]; after?: boolean; children?: ReactNode }) {
  const prof = useProfile();
  const admin = prof.profile?.role === "admin";
  // The upload form of a "photo needed" box goes away with its first photo, so its errors are kept here.
  const [problems, setProblems] = useState("");
  // Photos that belong to a place card are shown inside that card (and in the gallery), not in this band.
  const uploaded = useSitePhotos().filter((p) => p.section === section && !p.placeKey);

  const boxes = needed.map((s) => ({ s, mine: groupSitePhotos(uploaded.filter((u) => u.shotId === s.id)) }));
  const extras = groupSitePhotos(uploaded.filter((u) => !u.shotId || !needed.some((s) => s.id === u.shotId)));
  const stillNeeded = boxes.filter((b) => b.mine.length === 0);
  const filled = boxes.flatMap((b) => b.mine);
  const shown = [...filled, ...extras];

  const band = (have.length > 0 || shown.length > 0) && (
        <section className="section section--mist section--tight pg-photos" aria-labelledby="pg-photos-title">
          <div className="wrap">
            <h2 id="pg-photos-title" className="eyebrow pg-eyebrow">{T.title[lang]}</h2>
            <ul className="pg-photos__grid">
              {have.map((p) => <StaticCard key={p.file} p={p} lang={lang} />)}
              {shown.map((set) => <li key={set[0].groupId ?? set[0].id} className="pg-up-li"><PhotoSet set={set} lang={lang} admin={admin} section={section} /></li>)}
            </ul>
          </div>
        </section>
      );

  return (
    <>
      {!after && band}
      {children}
      {after && band}
      {(stillNeeded.length > 0 || admin) && (
        <section className="section section--tight pg-photos pg-photos--wanted" aria-labelledby="pg-wanted-title">
          <div className="wrap">
            <h2 id="pg-wanted-title" className="eyebrow pg-eyebrow">{stillNeeded.length > 0 ? T.wanted[lang] : T.title[lang]}</h2>
            {admin && problems && <p className="adm-msg adm-msg--bad adm-msg--lines" role="alert">{problems}</p>}
            {admin && filled.length > 0 && <p className="pg-wanted__note">{T.above[lang]} <a className="link" href="#pg-photos-title">{T.see[lang]}</a></p>}
            <ul className="pg-photos__grid">
              {stillNeeded.map(({ s }) => (
                <li key={s.id} className="pg-needed">
                  <b className="pg-needed__title">{T.needed[lang]}{s.title[lang]}</b>
                  <span className="pg-needed__detail">{s.detail[lang]}</span>
                  {admin && <SitePhotoUpload lang={lang} section={section} shotId={s.id} label={T.forThis[lang]} onProblems={setProblems} />}
                </li>
              ))}
              {admin && (
                <li className="pg-needed pg-needed--add">
                  <SitePhotoUpload lang={lang} section={section} label={T.another[lang]} />
                </li>
              )}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
