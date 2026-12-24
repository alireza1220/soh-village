"use client";
// Several pictures in a row inside a text: one slider, the caption follows the picture on screen.
import { useState } from "react";
import { PhotoFrame } from "./photo-frame";
import { PhotoSlider } from "./photo-slider";
import { PhotoZoom } from "./photo-zoom";

export function MdSlides({ lang, items }: { lang: "fa" | "en"; items: { url: string; cap: string }[] }) {
  const [pick, setPick] = useState(0);
  const i = Math.max(0, Math.min(pick, items.length - 1));
  return (
    <div className="md-fig">
      <PhotoZoom lang={lang} src={items[i].url} alt={items[i].cap}>
        <PhotoSlider
          lang={lang}
          keys={items.map((it, k) => `${k}:${it.url}`)}
          index={i}
          onIndex={setPick}
          label={lang === "fa" ? "عکس‌ها" : "Photos"}
          render={(k, near) => (near ? <PhotoFrame src={items[k].url} alt={items[k].cap} /> : <span className="pf" />)}
        />
      </PhotoZoom>
      {items[i]?.cap && <span className="md-cap">{items[i].cap}</span>}
    </div>
  );
}
