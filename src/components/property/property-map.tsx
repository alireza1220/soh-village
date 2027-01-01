import { useEffect, useRef, useState } from "react";
import type { LeafletMouseEvent, TileLayer } from "leaflet";
import { CatIcon } from "@/components/market-icons";
import { T } from "@/components/soh-map/text";
import { pin, toLatLon, useBaseLayer, type Base, type LatLon } from "@/components/soh-map/use-layers";
import { useLeaflet } from "@/components/soh-map/use-leaflet";
import type { Locale } from "@/lib/i18n";
import { MAP_PLACES, placeById } from "@/lib/map-places";
import "@/styles/soh-map.css";
import "@/styles/property-media.css";

type Props = {
  lang: Locale;
  lat: number | null;
  lon: number | null;
  disabled?: boolean;
  onChange?: (lat: number | null, lon: number | null) => void;
};

const home = placeById("soh-3") ?? MAP_PLACES[0];
const label = { fa: "موقعیت ملک", en: "Location" };

export function PropertyMap(props: Props) {
  const { lang, lat, lon, onChange } = props;
  const [open, setOpen] = useState(false);
  const pinned = lat !== null && lon !== null;
  if (!pinned && !onChange) return null;
  return (
    <section className="prop-media" inert={props.disabled}>
      <div className="mk-row">
        <h3>{label[lang]}</h3>
        {onChange && (!pinned && !open ? (
          <button type="button" className="btn btn--ghost" onClick={() => setOpen(true)}>
            <CatIcon cat="tourism" />{lang === "fa" ? "گذاشتن نشان" : "Add pin"}
          </button>
        ) : (
          <button type="button" className="sm-link" onClick={() => { onChange(null, null); setOpen(false); }}>
            {pinned ? (lang === "fa" ? "برداشتن نشان" : "Remove pin") : T.cancel[lang]}
          </button>
        ))}
      </div>
      {(pinned || open) && <PinMap key={onChange ? "draft" : `${lat},${lon}`} {...props} />}
      {pinned && <p aria-live="polite"><bdi dir="ltr">{lat}, {lon}</bdi></p>}
    </section>
  );
}

// This map has one local marker. Never put the pin in the village map data or a map link.
function PinMap({ lang, lat, lon, onChange }: Props) {
  const el = useRef<HTMLDivElement>(null);
  // Moving the pin must preserve the map's current zoom and position.
  const [start] = useState<{ centre: LatLon; zoom: number }>(() =>
    lat === null || lon === null ? { centre: [home.lat, home.lon], zoom: 15 } : { centre: [lat, lon], zoom: 17 },
  );
  const { ctx, failed } = useLeaflet(el, start.centre, start.zoom);
  const [base, setBase] = useState<Base>("satellite");
  const [unavailable, setUnavailable] = useState<Base | null>(null);
  useBaseLayer(ctx, base, lang);

  // Leaflet can start successfully while the imagery service is unreachable.
  useEffect(() => {
    if (!ctx) return;
    const layers: TileLayer[] = [];
    let missing = false;
    const events = {
      loading: () => { missing = false; },
      tileerror: () => { missing = true; },
      load: () => setUnavailable(missing ? base : null),
    };
    ctx.map.eachLayer((layer) => {
      if (!(layer instanceof ctx.lf.TileLayer)) return;
      layers.push(layer);
      layer.on(events);
    });
    return () => { for (const layer of layers) layer.off(events); };
  }, [ctx, base]);

  useEffect(() => {
    if (!ctx) return;
    const { map, lf } = ctx;
    const tap = (ev: LeafletMouseEvent) => onChange?.(...toLatLon(ev.latlng.wrap()));
    if (onChange) map.on("click", tap);
    const marker = lat !== null && lon !== null
      ? pin(lf, "sm-m--mine", [lat, lon], label[lang], label[lang], !!onChange).addTo(map)
      : null;
    if (marker && !onChange) map.panInside(marker.getLatLng(), { padding: [32, 48] });
    if (marker && onChange) marker.on("dragend", () => onChange(...toLatLon(marker.getLatLng().wrap())));
    return () => {
      map.off("click", tap);
      marker?.remove();
    };
  }, [ctx, lat, lon, lang, onChange]);

  if (failed) return <p role="alert">{lang === "fa" ? "نقشه بار نشد." : "The map did not load."}</p>;
  return (
    <div className={onChange ? "prop-media sm-pick" : "prop-media"}>
      {onChange && <p>{lat === null ? T.tapMap[lang] : T.tapMove[lang]}</p>}
      <div ref={el} className="sm-map" dir="ltr" role="region" aria-label={T.label[lang]} />
      {unavailable === base && <p role="alert" className="field-hint">
        {lang === "fa" ? "نقشه کامل بار نشد. نقشهٔ دیگر را امتحان کنید." : "The map did not fully load. Try the other map."}
      </p>}
      <div className="sm-row">
        {(["satellite", "streets"] as const).map((layer) => (
          <button type="button" className="sm-chip" key={layer} aria-pressed={layer === base} onClick={() => setBase(layer)}>
            {T[layer][lang]}
          </button>
        ))}
        {onChange && ctx && (
          <button className="sm-link" type="button" onClick={() => onChange(...toLatLon(ctx.map.getCenter().wrap()))}>
            {T.useCentre[lang]}
          </button>
        )}
      </div>
    </div>
  );
}
