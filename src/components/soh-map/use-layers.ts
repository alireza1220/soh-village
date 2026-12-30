"use client";
// Draws on the Leaflet map: tiles, the two line overlays, admins' roads, place pins and labels, private pins and the draft being edited.
import { useEffect, useRef, type RefObject } from "react";
import type * as Leaflet from "leaflet";
import type { Locale } from "@/lib/i18n";
import type { ShownPlace, ShownRoad } from "@/lib/map-features";
import { PLACE_STATUS } from "@/lib/map-places";
import type { MyPlace } from "@/lib/my-places";
import { T } from "./text";
import type { LeafletLib, MapCtx } from "./use-leaflet";

export type LatLon = [number, number];
export type Base = "satellite" | "streets";

const TILES: Record<Base, { url: string; attribution: string; maxNativeZoom: number }> = {
  satellite: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attribution: "Imagery © Esri, Maxar, Earthstar Geographics", maxNativeZoom: 17 },
  streets: { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', maxNativeZoom: 19 },
};

export function useBaseLayer(ctx: MapCtx | null, base: Base, lang: Locale) {
  useEffect(() => {
    if (!ctx) return;
    const t = TILES[base];
    const layer = ctx.lf.tileLayer(t.url, { attribution: t.attribution, maxZoom: 19, maxNativeZoom: t.maxNativeZoom }).addTo(ctx.map);
    return () => { layer.remove(); };
  }, [ctx, base]);
  useEffect(() => {
    if (!ctx) return;
    const zoom = ctx.lf.control.zoom({ zoomInTitle: T.zoomIn[lang], zoomOutTitle: T.zoomOut[lang] }).addTo(ctx.map);
    return () => { zoom.remove(); };
  }, [ctx, lang]);
}

/** public/map/roads.geojson or tracks.geojson, fetched the first time it is switched on. */
export function useLineOverlay(ctx: MapCtx | null, on: boolean, kind: "roads" | "tracks", lang: Locale) {
  useEffect(() => {
    if (!ctx || !on) return;
    const { lf, map } = ctx;
    let layer: Leaflet.Layer | null = null;
    let canvas: Leaflet.Renderer | null = null;
    const stop = new AbortController();
    fetch(`/map/${kind}.geojson`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: GeoJSON.FeatureCollection) => {
        if (stop.signal.aborted) return;
        const renderer = (canvas = lf.canvas({ pane: `sm-${kind}`, tolerance: 6 }));
        const tracks = kind === "tracks";
        layer = lf.geoJSON(data, {
          attribution: "© OpenStreetMap contributors, ODbL",
          interactive: tracks,
          style: () => ({ renderer, color: tracks ? "#ffd166" : "#ffffff", weight: tracks ? 2.5 : 1.5, opacity: 0.9, dashArray: tracks ? "6 6" : undefined }),
          onEachFeature: tracks ? (_f, l) => { const p = document.createElement("p"); p.dir = lang === "fa" ? "rtl" : "ltr"; p.lang = lang; p.textContent = T.track[lang]; l.bindPopup(p); } : undefined,
        }).addTo(map);
      })
      .catch(() => {}); // an overlay is an extra: without it the map still works
    return () => { stop.abort(); layer?.remove(); canvas?.remove(); };
  }, [ctx, on, kind, lang]);
}

export type MapHandlers = {
  /** A tap on the map or on a pin while something is being placed: true = used up. */
  tap: (at: LatLon) => boolean;
  openPlace: (id: string, viaKey: boolean) => void;
  openMine: (id: string, viaKey: boolean) => void;
  openRoad: (id: string, at: LatLon) => void;
  movePlace: (id: string, at: LatLon) => void;
};

/** Enter and Space work on a focused pin like a click. */
function onActivate(marker: Leaflet.Marker, fn: (viaKey: boolean) => void) {
  marker.on("click", () => fn(false));
  marker.on("keypress", (e) => {
    const k = (e as Leaflet.LeafletKeyboardEvent).originalEvent;
    if (k.key === "Enter" || k.key === " ") { k.preventDefault(); fn(true); }
  });
}

function pin(lf: LeafletLib, kind: string, at: LatLon, label: string, spoken: string, draggable = false): Leaflet.Marker {
  const box = document.createElement("span");
  box.className = "sm-pin";
  const dot = document.createElement("span");
  dot.className = "sm-dot";
  dot.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "sm-label";
  text.dir = "auto";
  text.textContent = label;
  box.append(dot, text);
  const marker = lf.marker(at, { icon: lf.divIcon({ html: box, className: `sm-m ${kind}`, iconSize: [32, 32] }), title: label, draggable, keyboard: true, riseOnHover: true });
  marker.on("add", () => marker.getElement()?.setAttribute("aria-label", spoken));
  return marker;
}

// Spots within a few hundred metres of the village centre: their names would cover each other until the map is closer.
const inCore = (p: ShownPlace) => p.cat !== "village" && Math.hypot(p.lat - 33.439, p.lon - 51.452) < 0.008;

const toLatLon = (p: Leaflet.LatLng): LatLon => [Math.round(p.lat * 1e6) / 1e6, Math.round(p.lng * 1e6) / 1e6];

export function usePlaceMarkers(ctx: MapCtx | null, places: ShownPlace[], moves: Record<string, LatLon>, draggable: boolean, hide: string | undefined, lang: Locale, handlers: RefObject<MapHandlers>) {
  useEffect(() => {
    if (!ctx) return;
    const group = ctx.lf.layerGroup().addTo(ctx.map);
    for (const p of places) {
      if (p.id === hide) continue;
      const name = lang === "fa" ? p.fa : p.en;
      const unsure = p.status !== "confirmed";
      const at: LatLon = moves[p.id] ?? [p.lat, p.lon];
      const m = pin(ctx.lf, `sm-m--${p.cat}${unsure ? " sm-m--unsure" : ""}${moves[p.id] ? " sm-m--moved" : ""}${inCore(p) ? " sm-m--core" : ""}`, at, name, unsure ? `${name} (${PLACE_STATUS[p.status][lang]})` : name, draggable);
      // Leaflet stacks by latitude only: keep the village's own name above its neighbours.
      m.setZIndexOffset(p.cat === "village" ? 1000 : p.cat === "landmark" ? 500 : 0);
      onActivate(m, (viaKey) => { if (!handlers.current.tap(at)) handlers.current.openPlace(p.id, viaKey); });
      m.on("dragend", () => handlers.current.movePlace(p.id, toLatLon(m.getLatLng())));
      m.addTo(group);
    }
    return () => { group.remove(); };
  }, [ctx, places, moves, draggable, hide, lang, handlers]);
}

export function useMyMarkers(ctx: MapCtx | null, places: MyPlace[], hide: string | undefined, lang: Locale, handlers: RefObject<MapHandlers>) {
  useEffect(() => {
    if (!ctx) return;
    const group = ctx.lf.layerGroup().addTo(ctx.map);
    for (const p of places) {
      if (p.id === hide) continue;
      const m = pin(ctx.lf, "sm-m--mine", [p.lat, p.lon], p.name, `${p.name} (${T.legendMine[lang]})`);
      m.setZIndexOffset(750);
      onActivate(m, (viaKey) => { if (!handlers.current.tap([p.lat, p.lon])) handlers.current.openMine(p.id, viaKey); });
      m.addTo(group);
    }
    return () => { group.remove(); };
  }, [ctx, places, hide, lang, handlers]);
}

export function useRoads(ctx: MapCtx | null, roads: ShownRoad[], hide: string | undefined, handlers: RefObject<MapHandlers>) {
  useEffect(() => {
    if (!ctx) return;
    const group = ctx.lf.layerGroup().addTo(ctx.map);
    for (const r of roads) {
      if (r.id === hide) continue;
      ctx.lf.polyline(r.path, { className: "sm-road__edge", weight: 7, interactive: false }).addTo(group);
      const line = ctx.lf.polyline(r.path, { className: "sm-road", weight: 4, bubblingMouseEvents: false }).addTo(group);
      line.on("click", (e) => {
        const at = toLatLon((e as Leaflet.LeafletMouseEvent).latlng);
        if (!handlers.current.tap(at)) handlers.current.openRoad(r.id, at);
      });
    }
    return () => { group.remove(); };
  }, [ctx, roads, hide, handlers]);
}

export type Draft =
  | { k: "pin"; at: LatLon; mine: boolean; label: string; onMove: (at: LatLon) => void }
  | { k: "line"; points: LatLon[]; onPoint: (i: number, at: LatLon) => void };

/** The pin or road being placed or edited: draggable, and not saved until the person says so. */
export function useDraft(ctx: MapCtx | null, draft: Draft | null) {
  const latest = useRef(draft);
  useEffect(() => { latest.current = draft; });
  const key = !draft ? "" : draft.k === "pin" ? JSON.stringify([draft.at, draft.mine, draft.label]) : JSON.stringify(draft.points);
  useEffect(() => {
    const d = latest.current;
    if (!ctx || !d) return;
    const { lf, map } = ctx;
    const group = lf.layerGroup().addTo(map);
    if (d.k === "pin") {
      const m = pin(lf, `${d.mine ? "sm-m--mine" : "sm-m--local"} sm-m--moved`, d.at, d.label, d.label, true).setZIndexOffset(2000).addTo(group);
      m.on("dragend", () => { const now = latest.current; if (now?.k === "pin") now.onMove(toLatLon(m.getLatLng())); });
    } else {
      lf.polyline(d.points, { className: "sm-road sm-road--draft", weight: 4, interactive: false }).addTo(group);
      d.points.forEach((p, i) => {
        const m = lf.marker(p, { icon: lf.divIcon({ className: "sm-vertex", iconSize: [28, 28] }), draggable: true, keyboard: false, zIndexOffset: 2000 }).addTo(group);
        m.on("dragend", () => { const now = latest.current; if (now?.k === "line") now.onPoint(i, toLatLon(m.getLatLng())); });
      });
    }
    return () => { group.remove(); };
  }, [ctx, key]);
}
