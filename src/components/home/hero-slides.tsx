"use client";
// The big picture at the top of the home page: uploaded photos in a random order, one per topic, with a title and a line or two on top.
// Whole photos only (never cropped): PhotoFrame fills the empty sides with a blurred copy.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Credit } from "@/components/credit";
import { Arrow } from "@/components/icons";
import { PhotoFrame } from "@/components/photo-frame";
import type { Locale } from "@/lib/i18n";
import type { Photo } from "@/lib/photos";
import { anchorOf, isHiddenOn, visiblePages } from "@/lib/site-layout";
import { captionAlt, GALLERY_PLACE, HOME_PLACE, showsIn, type SitePhoto } from "@/lib/site-photos";
import { useCardScope, useSiteLayout } from "@/lib/use-site-layout";
import { sitePhotoAsPhoto, useLoadedSitePhotos } from "@/lib/use-site-photos";

const EVERY = 7000;
const NONE: SitePhoto[] = [];
const T = {
  label: { fa: "عکس‌هایی از سُه", en: "Photos of Soh" },
  more: { fa: "بیشتر ببینید", en: "See more" },
  prev: { fa: "عکس قبلی", en: "Previous photo" },
  next: { fa: "عکس بعدی", en: "Next photo" },
  pause: { fa: "توقف نمایش", en: "Pause slideshow" },
  play: { fa: "پخش نمایش", en: "Play slideshow" },
};

type Slide = { id: string; photo: Photo; title: string; text: string; href: string };

/** Wide, sharp photos only: tall pictures and screenshots of text do not work this large. */
const fits = (p: SitePhoto) => p.width >= 1000 && p.width / p.height >= 1.25 && p.section !== "words";

/** The first one or two sentences. */
const sentences = (line: string) => line.split(/(?<=[.!?؟…]["»”')\]]*)\s+/).slice(0, 2).join(" ").trim();

/** A short first line is the title and the next line the text; otherwise the card (or section) names it. */
function words(caption: string | null, fallback: string): { title: string; text: string } {
  const lines = (caption ?? "").split("\n").map((l) => captionAlt(l, 600)).filter(Boolean);
  const [first = "", second = ""] = lines;
  if (first && first.length <= 70 && second) return { title: first, text: sentences(second) };
  if (first && first.length <= 45) return { title: first, text: "" };
  return { title: fallback, text: sentences(first) };
}

/** Numbers in [0, 1) that repeat for the same seed (mulberry32), so a re-render keeps the same order. */
function randoms(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<X>(list: X[], random: () => number): X[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function HeroSlides({ lang, cardTitles, sectionTitles, fallback }: {
  lang: Locale; /** card key -> title */ cardTitles: Record<string, string>; sectionTitles: Record<string, string>; /** shown when there are no uploaded photos */ fallback: Photo[];
}) {
  const all = useLoadedSitePhotos();
  const layout = useSiteLayout();
  const blocks = useCardScope()?.blocks;
  // One seed per visit, so the order stays put while the page is open.
  const [seed, setSeed] = useState<number | null>(null);
  useEffect(() => { queueMicrotask(() => setSeed(Math.floor(Math.random() * 2 ** 31))); }, []);

  // A very slow or hanging photo list must not leave the box empty.
  const [late, setLate] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setLate(true), 4000); return () => window.clearTimeout(t); }, []);
  const loaded = all ?? (late ? NONE : null);

  const slides = useMemo<Slide[] | null>(() => {
    if (loaded === null || seed === null) return null;
    // Many photos share one subject (a card, or one caption): pick a subject first, so no subject takes over.
    const topics = new Map<string, SitePhoto[]>();
    for (const p of loaded) {
      if (!fits(p) || !showsIn(p, GALLERY_PLACE) || p.hiddenIn.includes(HOME_PLACE) || p.hiddenIn.includes(p.section)) continue;
      // a card hidden on the home page, or not on its own page (where "See more" leads), keeps its photos out
      if (p.placeKey && (isHiddenOn(layout, p.placeKey, HOME_PLACE) || !visiblePages(layout, p.placeKey, p.section, blocks?.[p.placeKey]).includes(p.section))) continue;
      const k = p.placeKey ?? captionAlt((p.captionFa ?? p.captionEn ?? "").split("\n")[0]);
      const list = topics.get(k || p.id);
      if (list) list.push(p); else topics.set(k || p.id, [p]);
    }
    const random = randoms(seed);
    const out: Slide[] = shuffled([...topics.values()], random).flatMap((list) => {
      const p = list[Math.floor(random() * list.length)];
      const photo = sitePhotoAsPhoto(p);
      if (!photo) return [];
      const name = (p.placeKey && cardTitles[p.placeKey]) || sectionTitles[p.section] || "";
      const caption = lang === "fa" ? p.captionFa ?? p.captionEn : p.captionEn ?? p.captionFa;
      return [{ id: p.id, photo, ...words(caption, name), href: `/${lang}/${p.section === "village" ? "photos" : p.section}${p.placeKey ? `#${anchorOf(p.placeKey)}` : ""}` }];
    });
    if (out.length) return out;
    return shuffled(fallback, random).map((photo) => ({ id: photo.file, photo, title: photo.caption[lang], text: "", href: `/${lang}/photos` }));
  }, [loaded, seed, layout, blocks, cardTitles, sectionTitles, fallback, lang]);

  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const held = hover || focus;
  const [woke, setWoke] = useState(0);
  const count = slides?.length ?? 0;
  const i = count ? at % count : 0;

  useEffect(() => {
    if (count < 2 || paused || held) return;
    const t = window.setTimeout(() => { if (!document.hidden) setAt((n) => n + 1); }, EVERY);
    return () => window.clearTimeout(t);
  }, [at, count, paused, held, woke]);
  useEffect(() => { if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) queueMicrotask(() => setPaused(true)); }, []);
  // A tab left in the background skips its turn above; start counting again when it comes back.
  useEffect(() => {
    const back = () => { if (!document.hidden) setWoke((n) => n + 1); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  // The next uploaded photo is fetched ahead, so it is there when its turn comes.
  const ahead = count > 1 ? slides?.[(i + 1) % count].photo.url : undefined;
  useEffect(() => { if (ahead) new window.Image().src = ahead; }, [ahead]);

  const s = slides?.[i];
  return (
    <section className="hm-hero" aria-roledescription="carousel" aria-label={T.label[lang]}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(true); }} onPointerLeave={() => setHover(false)}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) setFocus(true); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false); }}>
      <noscript>
        {fallback[0] && <div className="hm-hero__slide"><PhotoFrame className="hm-hero__img" src={`/photos/${fallback[0].file}`} alt={fallback[0].alt[lang]} /></div>}
      </noscript>
      <div aria-live={paused || held ? "polite" : "off"}>
        {s && (
          <div className="hm-hero__slide" key={s.id} role="group" aria-roledescription={lang === "fa" ? "اسلاید" : "slide"} aria-label={`${i + 1} / ${count}`}>
            <PhotoFrame className="hm-hero__img" src={s.photo.url ?? `/photos/${s.photo.file}`} optimize={!s.photo.url} alt={s.photo.alt[lang]} sizes="(max-width: 1240px) 100vw, 1200px" lazy={false} />
            <div className="hm-hero__words">
              {s.title && <p className="hm-hero__title" dir="auto">{s.title}</p>}
              {s.text && s.text !== s.title && <p className="hm-hero__text" dir="auto">{s.text}</p>}
              <div className="hm-hero__foot">
                <Link href={s.href} className="hm-hero__more">{T.more[lang]} <Arrow /></Link>
                <span className="hm-hero__credit"><Credit p={s.photo} lang={lang} light /></span>
              </div>
            </div>
          </div>
        )}
      </div>
      {count > 1 && (
        <div className="hm-hero__controls">
          <button type="button" aria-label={T.prev[lang]} onClick={() => setAt(i + count - 1)}><span className="hm-hero__chev hm-hero__chev--prev" aria-hidden="true" /></button>
          <button type="button" aria-label={(paused ? T.play : T.pause)[lang]} onClick={() => setPaused((p) => !p)}><span className={paused ? "hm-hero__play" : "hm-hero__pause"} aria-hidden="true" /></button>
          <button type="button" aria-label={T.next[lang]} onClick={() => setAt(i + 1)}><span className="hm-hero__chev hm-hero__chev--next" aria-hidden="true" /></button>
        </div>
      )}
    </section>
  );
}
