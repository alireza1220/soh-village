"use client";

import { useState, type ReactNode } from "react";
import "@/styles/pages.css";
import type { Locale } from "@/lib/i18n";
import type { Photo, Shot } from "@/lib/photos";
import { eventPhotos, groupKey, groupSitePhotos, showsIn } from "@/lib/site-photos";
import { useCardScope } from "@/lib/use-site-layout";
import { useSitePhotos } from "@/lib/use-site-photos";
import { useProfile } from "@/lib/use-profile";
import { Markdown } from "@/components/markdown";
import { Credit } from "./credit";
import { PhotoFrame } from "./photo-frame";
import { PhotoSet } from "./photo-set";
import { SitePhotoUpload } from "./site-photo-upload";
import { PageBlock } from "./arrange/page";
import { HiddenMark, HideButton, MoveButtons, useLayoutSave } from "./arrange/tools";
import { applyOrder, cardPhotoAllowed, categorisedSets, isHiddenOn, isOnPage, reordered, swapped } from "@/lib/site-layout";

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

function StaticCard({ p, lang, tools }: { p: Photo; lang: Locale; tools?: ReactNode }) {
  return (
    <li className="pg-shot">
      <figure className="m-0">
        <PhotoFrame src={p.url ?? `/photos/${p.file}`} optimize={!p.url} alt={p.alt[lang]} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 300px" />
        <figcaption className="pg-shot__body">
          {p.url ? <div className="pg-shot__caption"><Markdown text={p.caption[lang]} lang={lang} className="md--caption" /></div> : <span className="pg-shot__caption">{p.caption[lang]}</span>}
          <Credit p={p} lang={lang} />
        </figcaption>
      </figure>
      {tools}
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
  // This band: the section's own photos (those of a place card are shown inside the card; admins also see the hidden ones,
  // marked), then photos of other sections that were ticked for this page. All of them are in the gallery too.
  const all = useSitePhotos();
  const save = useLayoutSave(lang);
  const scope = useCardScope();
  const blocks = scope?.blocks;
  // A photo set in a category of this page shows under that heading, not up here.
  const categorised = categorisedSets(save.layout, scope?.categories ?? []);
  const own = all.filter((p) => p.section === section && !p.placeKey && (admin || showsIn(p, section)));
  // A shared card already owns its photos here, even if the photo was ticked separately first.
  const borrowed = all.filter((p) => {
    if (p.section === section || !showsIn(p, section)) return false;
    if (!p.placeKey) return true;
    if (isOnPage(save.layout, p.placeKey, p.section, section)) return false;
    return admin || cardPhotoAllowed(save.layout, p.placeKey, p.section, section, blocks?.[p.placeKey]);
  });

  // A box is filled by a photo that visitors can see here.
  const boxes = needed.map((s) => ({ s, mine: own.filter((u) => u.shotId === s.id && showsIn(u, section)) }));
  const stillNeeded = boxes.filter((b) => b.mine.length === 0);
  const filled = boxes.flatMap((b) => b.mine).filter((u) => !categorised.has(groupKey(u)));
  const shown = groupSitePhotos([...filled, ...own.filter((u) => !filled.includes(u)), ...borrowed].filter((u) => !categorised.has(groupKey(u))));

  // Static photos and uploaded sets share one saved order.
  const list = `photos|${section}/_photos`;
  const entries = applyOrder(
    [...have.map((p) => ({ key: `f:${p.file}`, still: p, set: undefined })), ...shown.map((set) => ({ key: groupKey(set[0]), still: undefined, set }))],
    (e) => e.key,
    save.layout.orders[list],
  );
  const move = (i: number, j: number) => (j < 0 || j >= entries.length ? null : () => void save.order({ [list]: reordered(save.layout.orders[list], swapped(entries.map((e) => e.key), i, j)) }));
  const tools = (i: number) => admin && (
    <div className="pg-tools"><MoveButtons photo lang={lang} name={`${T.nth[lang]} ${i + 1}`} up={move(i, i - 1)} down={move(i, i + 1)} /></div>
  );

  // The band can sit above or below the text, or be hidden from this page.
  const block = `${section}/_photos`;
  const position = `band|${section}`;
  const below = save.layout.orders[position] ? save.layout.orders[position][0] === "content" : !!after;
  const hidden = isHiddenOn(save.layout, block, section);
  const place = (under: boolean) => void save.order({ [position]: under ? ["content", "photos"] : ["photos", "content"] });

  const band = entries.length > 0 && (admin || !hidden) && (
        <section className="section section--mist section--tight pg-photos" aria-labelledby="pg-photos-title">
          <div className="wrap">
            <h2 id="pg-photos-title" className="eyebrow pg-eyebrow">{T.title[lang]}</h2>
            {admin && (
              <div className="pg-tools pg-unit__bar">
                {hidden && <HiddenMark lang={lang} />}
                <MoveButtons lang={lang} name={T.title[lang]} up={below ? () => place(false) : null} down={below ? null : () => place(true)} />
                <HideButton lang={lang} name={T.title[lang]} hidden={hidden} onClick={() => void save.show(block, section, { [section]: hidden })} />
              </div>
            )}
            {save.err && <p className="adm-msg adm-msg--bad" role="alert">{save.err}</p>}
            <ul className={`pg-photos__grid${hidden ? " pg-dim" : ""}`}>
              {entries.map((e, i) => e.still
                ? <StaticCard key={e.key} p={e.still} lang={lang} tools={tools(i)} />
                : <li key={e.key} className="pg-up-li"><PhotoSet set={e.set!} event={eventPhotos(all, e.set![0])} lang={lang} admin={admin} place={section} />{tools(i)}</li>)}
            </ul>
          </div>
        </section>
      );

  return (
    <>
      {!below && band}
      {children}
      {below && band}
      {(stillNeeded.length > 0 || admin) && (
        <PageBlock lang={lang} block={`${section}/_wanted`} name={T.wanted}>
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
        </PageBlock>
      )}
    </>
  );
}
