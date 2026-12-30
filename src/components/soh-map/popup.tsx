"use client";
// What is written in a map popup. Rendered by React into Leaflet's popup, so names are never treated as HTML.
import { useState, type ReactNode } from "react";
import { textLang } from "@/lib/forum";
import type { Locale } from "@/lib/i18n";
import type { ShownPlace, ShownRoad } from "@/lib/map-features";
import { PLACE_CATS, PLACE_STATUS, placeHref } from "@/lib/map-places";
import type { MyPlace } from "@/lib/my-places";
import { T } from "./text";

/** A name or note in its own language and direction, whatever the page's. */
export function Words({ text, className }: { text: string; className?: string }) {
  return <span className={className} lang={textLang(text)} dir="auto">{text}</span>;
}

function Google({ lat, lon, lang }: { lat: number; lon: number; lang: Locale }) {
  return (
    <a className="link" href={`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`} target="_blank" rel="noopener noreferrer">
      {T.google[lang]}<span className="sr-only">{T.newTab[lang]}</span>
    </a>
  );
}

export function PlacePopup({ place, lang, children }: { place: ShownPlace; lang: Locale; children?: ReactNode }) {
  const [copy, setCopy] = useState<{ id: string; done: boolean; url: string } | null>(null);
  const name = lang === "fa" ? place.fa : place.en;
  const other = lang === "fa" ? place.en : place.fa;
  const note = (lang === "fa" ? place.noteFa || place.noteEn : place.noteEn || place.noteFa).trim();
  const copyLink = async () => {
    const url = `${window.location.origin}${placeHref(lang, place.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopy({ id: place.id, done: true, url });
    } catch {
      setCopy({ id: place.id, done: false, url }); // no clipboard: show the address to copy by hand
    }
  };
  const mine = copy?.id === place.id ? copy : null;
  return (
    <>
      <h3 className="sm-pop__name"><Words text={name} /></h3>
      {other !== name && <p className="sm-pop__other"><Words text={other} /></p>}
      <p className="sm-pop__meta">
        <span className="chip">{PLACE_CATS[place.cat][lang]}</span>
        <span className={`chip${place.status === "confirmed" ? "" : " chip-unverified"}`}>{PLACE_STATUS[place.status][lang]}</span>
      </p>
      {note && <p className="sm-pop__note"><Words text={note} /></p>}
      <div className="sm-pop__links">
        <button type="button" className="sm-link" onClick={() => void copyLink()}>{T.copy[lang]}</button>
        <Google lat={place.lat} lon={place.lon} lang={lang} />
      </div>
      <p className="sm-pop__meta" role="status">{mine?.done ? T.copied[lang] : ""}</p>
      {mine && !mine.done && <input className="input" dir="ltr" readOnly value={mine.url} aria-label={T.copy[lang]} onFocus={(e) => e.target.select()} />}
      {children}
    </>
  );
}

export function MyPopup({ place, lang, children }: { place: MyPlace; lang: Locale; children?: ReactNode }) {
  return (
    <>
      <h3 className="sm-pop__name"><Words text={place.name} /></h3>
      <p className="sm-pop__other">{T.onlyYou[lang]}</p>
      {place.note && <p className="sm-pop__note"><Words text={place.note} /></p>}
      <div className="sm-pop__links"><Google lat={place.lat} lon={place.lon} lang={lang} /></div>
      {children}
    </>
  );
}

export function RoadPopup({ road, lang, children }: { road: ShownRoad; lang: Locale; children?: ReactNode }) {
  const note = (lang === "fa" ? road.noteFa || road.noteEn : road.noteEn || road.noteFa).trim();
  return (
    <>
      <h3 className="sm-pop__name"><Words text={lang === "fa" ? road.fa : road.en} /></h3>
      <p className="sm-pop__meta"><span className="chip">{T.road[lang]}</span></p>
      {note && <p className="sm-pop__note"><Words text={note} /></p>}
      {children}
    </>
  );
}
