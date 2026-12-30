"use client";
// Creates the Leaflet map in the browser only (leaflet touches `window` as soon as it is imported).
import { useEffect, useState, type RefObject } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

export type LeafletLib = typeof Leaflet;
export type MapCtx = { lf: LeafletLib; map: Leaflet.Map; popup: Leaflet.Popup; autoPan: (on: boolean) => void };

export function useLeaflet(ref: RefObject<HTMLDivElement | null>, centre: [number, number], zoom: number) {
  const [ctx, setCtx] = useState<MapCtx | null>(null);
  const [failed, setFailed] = useState(false);
  const [lat, lon] = centre;
  useEffect(() => {
    let alive = true;
    let map: Leaflet.Map | null = null;
    let sizes: ResizeObserver | null = null;
    import("leaflet")
      .then((mod) => {
        const el = ref.current;
        if (!alive || !el) return;
        const lf = ((mod as unknown as { default?: LeafletLib }).default ?? mod) as LeafletLib;
        // The wheel zooms only after a click in the map, so scrolling the page never gets caught.
        map = lf.map(el, { center: [lat, lon], zoom, maxZoom: 19, scrollWheelZoom: false, zoomControl: false });
        const m = map;
        // The map follows the size of its box: full screen, a bar appearing above it, a phone turning.
        sizes = new ResizeObserver(() => m.invalidateSize());
        sizes.observe(el);
        m.on("focus click", () => m.scrollWheelZoom.enable());
        m.on("blur mouseout", () => m.scrollWheelZoom.disable());
        // Far out, only village names are written, so they do not pile up (soh-map.css).
        const labels = () => { el.classList.toggle("sm-map--wide", m.getZoom() < 15); el.classList.toggle("sm-map--mid", m.getZoom() < 13); el.classList.toggle("sm-map--far", m.getZoom() < 10); };
        m.on("zoomend", labels);
        labels();
        // Background lines, under admins' roads. A pane each: the roads canvas must never take the taps meant for a track.
        m.createPane("sm-roads").style.zIndex = "340";
        m.createPane("sm-tracks").style.zIndex = "350";
        const popup = lf.popup({ maxWidth: 280, minWidth: 220, autoPanPadding: [16, 16] });
        setCtx({ lf, map: m, popup, autoPan: (on) => { popup.options.autoPan = on; } });
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => {
      alive = false;
      setCtx(null);
      sizes?.disconnect();
      map?.remove();
    };
  }, [ref, lat, lon, zoom]);
  return { ctx, failed };
}
