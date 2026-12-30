"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n";
import type { MediaItem } from "@/lib/media-types";
import type { Photo } from "@/lib/photos";
import { GALLERY_PLACE, showsIn } from "@/lib/site-photos";
import { sitePhotoAsPhoto, useSitePhotos } from "@/lib/use-site-photos";
import { Markdown } from "./markdown";
import { LongText } from "./long-text";
import { mainLang } from "@/lib/forum";
import { Credit } from "./credit";
import { MediaCard } from "./media-preview";
import { PhotoFrame } from "./photo-frame";
import { cardPhotoAllowed } from "@/lib/site-layout";
import { useProfile } from "@/lib/use-profile";
import { useSiteLayout } from "@/lib/use-site-layout";
import "@/styles/misc.css";

export type GalleryGroup = { id: string; title: string; photos: Photo[]; media: MediaItem[] };
type Filter = "all" | "photos" | "videos";
const MEDIA_CAP = 8;
const PHOTO_CAP = 8;

const T = {
  filter: { fa: "نمایش", en: "Show" },
  group: { fa: "فیلتر گالری", en: "Filter the gallery" },
  all: { fa: "همه", en: "All" },
  photos: { fa: "عکس‌ها", en: "Photos" },
  videos: { fa: "ویدیوها و پست‌ها", en: "Videos and posts" },
  eyebrow: { fa: "گالری", en: "Gallery" },
  none: { fa: "چیزی برای نمایش نیست.", en: "Nothing to show." },
  count: { fa: "مورد", en: "items" },
};

const NO_BLOCKS: Record<string, string> = {};

/** Photos, videos and posts in one gallery, grouped by section, with an All / Photos / Videos filter. */
export function Gallery({ groups: base, lang, titles = {}, blocks = NO_BLOCKS, children }: { groups: GalleryGroup[]; lang: Locale; /** section slug -> title, for groups that only exist because of an uploaded photo */ titles?: Record<string, string>; /** card key -> the page block it is written in */ blocks?: Record<string, string>; children?: ReactNode }) {
  // Photos admins uploaded join the group of their section (a new group is added when the section had none).
  const uploaded = useSitePhotos();
  const layout = useSiteLayout();
  const admin = useProfile().profile?.role === "admin";
  const groups = useMemo(() => {
    const out = base.map((g) => ({ ...g, photos: [...g.photos] }));
    for (const sp of uploaded) {
      if (!showsIn(sp, GALLERY_PLACE)) continue;
      // the photos of a card that is hidden everywhere are not in the gallery either
      if (!admin && sp.placeKey && !cardPhotoAllowed(layout, sp.placeKey, sp.section, GALLERY_PLACE, blocks[sp.placeKey])) continue;
      const ph = sitePhotoAsPhoto(sp);
      if (!ph) continue;
      let g = out.find((x) => x.id === sp.section);
      if (!g) { g = { id: sp.section, title: titles[sp.section] ?? sp.section, photos: [], media: [] }; out.push(g); }
      g.photos.push(ph);
    }
    return out;
  }, [base, uploaded, titles, layout, admin, blocks]);
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<Photo | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [more, setMore] = useState<Record<string, boolean>>({});
  const fa = lang === "fa";
  const focusAfter = useRef<{ id: string; index: number } | null>(null);
  // After "Show all", the button unmounts; move focus to the first newly revealed tile.
  useEffect(() => {
    const at = focusAfter.current;
    if (!at) return;
    focusAfter.current = null;
    document.getElementById(`gl-${at.id}`)?.children[at.index]?.querySelector<HTMLElement>("button, a")?.focus();
  }, [more]);
  // Open the dialog after React has rendered the photo into it, so the Close button exists and can take focus.
  useEffect(() => {
    if (!open || !ref.current) return;
    if (!ref.current.open) ref.current.showModal();
    closeRef.current?.focus();
  }, [open]);

  const shown = groups
    .map((g) => ({ ...g, photos: filter === "videos" ? [] : g.photos, media: filter === "photos" ? [] : g.media }))
    .filter((g) => g.photos.length + g.media.length > 0);
  const total = shown.reduce((n, g) => n + g.photos.length + g.media.length, 0);
  const num = (n: number) => (fa ? n.toLocaleString("fa-IR") : String(n));

  return (
    <>
      <div className="mp-filter" role="group" aria-label={T.group[lang]}>
        <p className="mp-filter__label" aria-hidden="true">{T.filter[lang]}</p>
        <div className="tabs">
          {(["all", "photos", "videos"] as const).map((f) => (
            <button key={f} type="button" className="tab" aria-pressed={filter === f} onClick={() => setFilter(f)}>{T[f][lang]}</button>
          ))}
        </div>
        <p className="tab-count" role="status" aria-live="polite">{num(total)} {T.count[lang]}</p>
      </div>
      {shown.length === 0 && <p className="notice">{T.none[lang]}</p>}
      {shown.length > 1 && (
        <nav aria-label={fa ? "موضوع‌های گالری" : "Gallery topics"}>
          <ul className="ms-jump">
            {shown.map((g) => <li key={g.id}><a href={`#g-${g.id}`}>{g.title}</a></li>)}
          </ul>
        </nav>
      )}
      {/* without JavaScript the "show all" button cannot work, so nothing is hidden */}
      <noscript><style>{".ms-tiles > .ms-tile[hidden]{display:flex}"}</style></noscript>
      {shown.map((g) => {
        const capped = g.media.length > MEDIA_CAP && !more[g.id];
        const media = capped ? g.media.slice(0, MEDIA_CAP) : g.media;
        const cappedPhotos = g.photos.length > PHOTO_CAP && !more[`photos:${g.id}`];
        // a caption shared by several photos is printed once per topic; the enlarged view always has it
        const repeated = g.photos.map((p, i) => g.photos.findIndex((x) => x.caption[lang] === p.caption[lang]) < i);
        return (
          <section key={g.id} className="ms-block" aria-labelledby={`g-${g.id}`}>
            <div className="ms-head">
              <p className="eyebrow">{T.eyebrow[lang]}</p>
              <h2 id={`g-${g.id}`}>{g.title}</h2>
            </div>
            <ul className="ms-tiles" id={`gl-${g.id}`}>
              {/* every photo is in the HTML; the ones past the cap are hidden (their lazy images do not load) */}
              {g.photos.map((p, i) => (
                <li key={`${p.section}-${p.file}`} className="ms-tile" hidden={cappedPhotos && i >= PHOTO_CAP}>
                  <button type="button" onClick={() => setOpen(p)} className="ms-tile__btn" aria-label={(fa ? "بزرگ‌نمایی: " : "Enlarge: ") + p.alt[lang]}>
                    <PhotoFrame src={p.url ?? `/photos/${p.file}`} optimize={!p.url} alt={p.alt[lang]} className="ms-tile__img" sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 280px" />
                    {p.scope === "region" && <span className="region-badge">{fa ? "عکس منطقه، نه سُه" : "Region photo, not Soh"}</span>}
                  </button>
                  <div className="ms-tile__body">
                    {repeated[i] ? null : p.url ? <LongText text={p.caption[lang]} lang={lang} /> : <p>{p.caption[lang]}</p>}
                    <Credit p={p} lang={lang} />
                  </div>
                </li>
              ))}
              {media.map((m) => <MediaCard key={m.id} item={m} lang={lang} variant="tile" />)}
            </ul>
            {cappedPhotos && (
              <button type="button" className="btn btn--ghost mp-more" onClick={() => { focusAfter.current = { id: g.id, index: PHOTO_CAP }; setMore((s) => ({ ...s, [`photos:${g.id}`]: true })); }}>
                {fa ? `نمایش همه‌ی ${num(g.photos.length)} عکس` : `Show all ${g.photos.length} photos`}
              </button>
            )}
            {capped && (
              <button type="button" className="btn btn--ghost mp-more" onClick={() => { focusAfter.current = { id: g.id, index: g.photos.length + MEDIA_CAP }; setMore((s) => ({ ...s, [g.id]: true })); }}>
                {fa ? `نمایش همه‌ی ${num(g.media.length)} ویدیو و پست` : `Show all ${g.media.length} videos and posts`}
              </button>
            )}
          </section>
        );
      })}
      {children}
      <dialog
        ref={ref}
        onClose={() => setOpen(null)}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
        className="ms-lightbox"
        aria-label={fa ? "عکس بزرگ" : "Enlarged photo"}
      >
        {open && (
          <figure className="ms-lightbox__fig">
            <PhotoFrame key={open.url ?? open.file} src={open.url ?? `/photos/${open.file}`} optimize={!open.url} alt={open.alt[lang]} className="ms-lightbox__img" sizes="96vw" lazy={false} />
            <figcaption className="ms-lightbox__cap">
              {open.scope === "region" && <span className="chip">{fa ? "عکس منطقه، نه سُه" : "Region photo, not Soh"}</span>}
              {open.url ? <Markdown text={open.caption[lang]} lang={mainLang(open.caption[lang])} className="md--caption" /> : <span>{open.caption[lang]}</span>}
              <Credit p={open} lang={lang} />
              <button type="button" ref={closeRef} className="btn btn--dark" onClick={() => ref.current?.close()}>{fa ? "بستن" : "Close"}</button>
            </figcaption>
          </figure>
        )}
      </dialog>
    </>
  );
}
