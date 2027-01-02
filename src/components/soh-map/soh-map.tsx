"use client";
// The interactive village map: everyone sees the places, members keep private pins, admins edit the public map.
// Data: src/lib/map-places.ts + admins' changes (src/lib/map-features.ts). Member places: src/lib/my-places.ts.
import "@/styles/soh-map.css";
import "@/styles/admin.css";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog, DiscardDialog, useLeaveWarning } from "@/components/admin/confirm-dialog";
import { useSession } from "@/components/use-session";
import { dirOf, type Locale } from "@/lib/i18n";
import { MAP_LIMITS, mergeMap, SHIPPED_ID, type MapFeature, type PlaceFields, type RoadFields } from "@/lib/map-features";
import { MAP_PLACES, PLACE_CATS, placeById, type PlaceCat } from "@/lib/map-places";
import type { MyPlace } from "@/lib/my-places";
import { loginHref, rememberNext } from "@/lib/return-to";
import { foldText } from "@/lib/use-dialect";
import { useProfile } from "@/lib/use-profile";
import { MyForm, PlaceForm, RoadForm, type RoadNames } from "./forms";
import { MyPopup, PlacePopup, RoadPopup, Words } from "./popup";
import { mapError, T } from "./text";
import { useFullScreen } from "./use-full-screen";
import { useBaseLayer, useDraft, useLineOverlay, useMyMarkers, usePlaceMarkers, useRoads, type Base, type Draft, type LatLon, type MapHandlers } from "./use-layers";
import { useLeaflet } from "./use-leaflet";
import { myPost, useFeatures, useMyPlaces } from "./use-map-data";

/** What the person is doing right now. Nothing is saved until they press Save. */
type Tool =
  | { k: "none" }
  | { k: "pickMy" }
  | { k: "myForm"; id?: string; at: LatLon; name: string; note: string }
  | { k: "myMove"; id: string; at: LatLon }
  | { k: "pickPlace" }
  | { k: "placeForm"; id?: string; at: LatLon; fields: PlaceFields }
  | { k: "draw"; points: LatLon[] }
  | { k: "points"; id: string; points: LatLon[] }
  | { k: "roadForm"; id?: string; points: LatLon[]; fields: RoadNames };

type Sel = { k: "place" | "my"; id: string } | { k: "road"; id: string; at: LatLon };
type Ask = { title: string; text: string; run: () => Promise<void> };

const CATS = Object.keys(PLACE_CATS) as PlaceCat[];
const FIRST_CATS: ReadonlySet<PlaceCat> = new Set(CATS.filter((c) => c !== "city"));
const HOME = placeById("soh-3") ?? MAP_PLACES[0];
const HOME_AT: LatLon = [HOME.lat, HOME.lon];
const NO_ROAD: RoadNames = { nameFa: "", nameEn: "", noteFa: "", noteEn: "" };
const hashPlace = () => /^#place=([\w-]+)$/.exec(window.location.hash)?.[1];

export function SohMap({ lang, initial }: { lang: Locale; initial: MapFeature[] }) {
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const toolBar = useRef<HTMLDivElement>(null);
  const noticeEl = useRef<HTMLParagraphElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const popBody = useRef<HTMLDivElement>(null);
  const { ctx, failed } = useLeaflet(mapEl, HOME_AT, 13);
  const [full, setFull] = useFullScreen(box);
  const [more, setMore] = useState(false); // phones: layers and categories open
  const { features, setFeatures, settled } = useFeatures(initial);
  const { session, ready } = useSession();
  const userId = session?.user.id ?? null;
  const admin = useProfile().profile?.role === "admin";
  const mine = useMyPlaces(userId);

  const [base, setBase] = useState<Base>("satellite");
  const [roadsOn, setRoadsOn] = useState(false);
  const [tracksOn, setTracksOn] = useState(false);
  const [cats, setCats] = useState(FIRST_CATS);
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<Sel | null>(null);
  const [wantEdit, setEdit] = useState(false);
  const [rawMoves, setMoves] = useState<Record<string, LatLon>>({});
  const [rawTool, setTool] = useState<Tool>({ k: "none" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [leaving, setLeaving] = useState(false); // "Done editing" was pressed with a form or a drawing open
  const [popEl] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));

  // Logging out (or losing the admin role) drops what that person was doing.
  const edit = wantEdit && admin;
  const moves = useMemo(() => (edit ? rawMoves : {}), [edit, rawMoves]);
  const memberTool = rawTool.k === "pickMy" || rawTool.k === "myForm" || rawTool.k === "myMove";
  const tool: Tool = (memberTool ? userId : edit) ? rawTool : { k: "none" };
  const moved = Object.keys(moves).length;
  // An open form or a started drawing: leaving edit mode would throw it away.
  const unsaved = edit && tool.k !== "none" && tool.k !== "pickMy" && tool.k !== "pickPlace" && !(tool.k === "draw" && !tool.points.length);
  useLeaveWarning(unsaved || moved > 0);

  const { places, roads } = useMemo(() => mergeMap(features), [features]);
  const onMap = useMemo(() => places.filter((p) => cats.has(p.cat)), [places, cats]);
  const q = foldText(query);
  const listed = useMemo(() => {
    const collator = new Intl.Collator(lang);
    return (q ? places.filter((p) => foldText(p.fa).includes(q) || foldText(p.en).includes(q)) : onMap).toSorted((a, b) => collator.compare(a[lang], b[lang]));
  }, [places, onMap, q, lang]);
  const removed = useMemo(() => features.flatMap((f) => { const p = f.hidden ? placeById(f.id) : undefined; return p ? [p] : []; }), [features]);

  const selPlace = sel?.k === "place" ? places.find((p) => p.id === sel.id) : undefined;
  const selMine = sel?.k === "my" ? mine.places.find((p) => p.id === sel.id) : undefined;
  const selRoad = sel?.k === "road" ? roads.find((r) => r.id === sel.id) : undefined;
  const selAt: LatLon | null = selPlace ? (moves[selPlace.id] ?? [selPlace.lat, selPlace.lon]) : selMine ? [selMine.lat, selMine.lon] : selRoad && sel?.k === "road" ? sel.at : null;
  const selLat = selAt?.[0], selLon = selAt?.[1];

  const begin = (next: Tool) => {
    setTool(next); setSel(null); setError(""); setNotice("");
    if (next.k === "none") return;
    // Forms sit under the map; the other tools keep their instructions and buttons above it.
    requestAnimationFrame(() => {
      if (next.k === "myForm" || next.k === "placeForm" || next.k === "roadForm") panel.current?.scrollIntoView({ block: "nearest" });
      else toolBar.current?.scrollIntoView({ block: "start" });
    });
  };
  const stop = () => begin({ k: "none" });

  const newPlace = (at: LatLon): Tool => ({ k: "placeForm", at, fields: { nameFa: "", nameEn: "", cat: "local", status: "confirmed", noteFa: "", noteEn: "", lat: at[0], lon: at[1] } });
  const tap = (at: LatLon): boolean => {
    switch (tool.k) {
      case "pickMy": begin({ k: "myForm", at, name: "", note: "" }); return true;
      case "pickPlace": begin(newPlace(at)); return true;
      case "myForm": if (tool.id) return false; setTool({ ...tool, at }); return true;
      case "placeForm": if (tool.id) return false; setTool({ ...tool, at }); return true;
      case "myMove": setTool({ ...tool, at }); return true;
      case "draw": if (tool.points.length < MAP_LIMITS.points) setTool({ k: "draw", points: [...tool.points, at] }); return true;
      case "points":
      case "roadForm": return true;
      default: return false;
    }
  };

  /** A pin opened with the keyboard: focus moves into its popup, and Escape brings it back. */
  const focusPopup = () => {
    opener.current = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => popBody.current?.focus({ preventScroll: true }));
  };

  const handlers = useRef<MapHandlers>(null!);
  useEffect(() => {
    handlers.current = {
      tap,
      openPlace: (id, viaKey) => { ctx?.autoPan(true); setSel({ k: "place", id }); if (viaKey) focusPopup(); },
      openMine: (id, viaKey) => { ctx?.autoPan(true); setSel({ k: "my", id }); if (viaKey) focusPopup(); },
      openRoad: (id, at) => { ctx?.autoPan(true); setSel({ k: "road", id, at }); },
      movePlace: (id, at) => { setMoves((m) => ({ ...m, [id]: at })); setSel(null); setNotice(""); },
    };
  });

  // Map taps, and the popup closing by its own button or a tap elsewhere.
  useEffect(() => {
    if (!ctx) return;
    const { map, popup } = ctx;
    const click = (e: { latlng: { lat: number; lng: number } }) => { handlers.current.tap([Math.round(e.latlng.lat * 1e6) / 1e6, Math.round(e.latlng.lng * 1e6) / 1e6]); };
    const closed = (e: { popup: unknown }) => { if (e.popup === popup) setSel(null); };
    const opened = () => popup.getElement()?.querySelector(".leaflet-popup-close-button")?.setAttribute("aria-label", T.close[lang]);
    map.on("click", click);
    map.on("popupclose", closed);
    map.on("popupopen", opened);
    return () => { map.off("click", click); map.off("popupclose", closed); map.off("popupopen", opened); };
  }, [ctx, lang]);

  // Quick double taps add two points; they must not zoom as well.
  const drawing = tool.k === "draw";
  useEffect(() => {
    if (!ctx || !drawing) return;
    ctx.map.doubleClickZoom.disable();
    return () => { ctx.map.doubleClickZoom.enable(); };
  }, [ctx, drawing]);

  useEffect(() => {
    if (!ctx || !popEl) return;
    const { map, popup } = ctx;
    if (selLat === undefined || selLon === undefined) { popup.close(); return; }
    popup.setContent(popEl).setLatLng([selLat, selLon]).openOn(map);
    popup.update();
  }, [ctx, popEl, lang, sel, selLat, selLon, edit, userId]);

  useBaseLayer(ctx, base, lang);
  useLineOverlay(ctx, roadsOn, "roads", lang);
  useLineOverlay(ctx, tracksOn, "tracks", lang);
  useRoads(ctx, roads, tool.k === "points" || tool.k === "roadForm" ? tool.id : undefined, handlers);
  usePlaceMarkers(ctx, onMap, moves, edit, tool.k === "placeForm" ? tool.id : undefined, lang, handlers);
  useMyMarkers(ctx, mine.places, tool.k === "myForm" || tool.k === "myMove" ? tool.id : undefined, lang, handlers);
  const draft: Draft | null =
    tool.k === "myForm" || tool.k === "myMove"
      ? { k: "pin", at: tool.at, mine: true, label: (tool.k === "myForm" ? tool.name : mine.places.find((p) => p.id === tool.id)?.name) || T.newPin[lang], onMove: (at) => setTool({ ...tool, at }) }
      : tool.k === "placeForm"
        ? { k: "pin", at: tool.at, mine: false, label: tool.fields[lang === "fa" ? "nameFa" : "nameEn"] || T.newPlace[lang], onMove: (at) => setTool({ ...tool, at }) }
        : tool.k === "draw" || tool.k === "points" || tool.k === "roadForm"
          ? { k: "line", points: tool.points, onPoint: (i, at) => setTool({ ...tool, points: tool.points.map((p, n) => (n === i ? at : p)) }) }
          : null;
  useDraft(ctx, draft);

  /** Fly to a spot and open its popup, leaving room for the popup above the pin. */
  const flyTo = useCallback((at: LatLon, next: Sel, zoom = 15) => {
    setSel(next);
    if (!ctx) return;
    const { map, lf } = ctx;
    ctx.autoPan(false);
    const z = Math.max(map.getZoom(), zoom);
    const to = map.unproject(map.project(lf.latLng(at), z).subtract([0, 110]), z);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || map.getCenter().distanceTo(to) < 1) map.setView(to, z, { animate: false });
    else map.flyTo(to, z, { duration: 0.9 });
  }, [ctx]);

  const goPlace = useCallback((p: { id: string; cat: PlaceCat; lat: number; lon: number }, focus: boolean) => {
    setCats((c) => (c.has(p.cat) ? c : new Set([...c, p.cat])));
    flyTo([p.lat, p.lon], { k: "place", id: p.id }, p.cat === "city" || p.cat === "area" ? 12 : 15);
    mapEl.current?.scrollIntoView({ block: "nearest" });
    if (focus) requestAnimationFrame(() => popBody.current?.focus({ preventScroll: true }));
  }, [flyTo]);

  // A link to #place=<id> (on arrival, or while already here) opens that place.
  const placesNow = useRef(places);
  useEffect(() => { placesNow.current = places; });
  useEffect(() => {
    if (!ctx || !settled) return;
    const go = () => {
      const id = hashPlace();
      const p = id ? placesNow.current.find((x) => x.id === id) : undefined;
      if (!p) return;
      goPlace(p, false);
      mapEl.current?.scrollIntoView({ block: "center" });
    };
    const frame = requestAnimationFrame(go);
    window.addEventListener("hashchange", go);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("hashchange", go); };
  }, [ctx, settled, goPlace]);

  const fromList = (fn: () => void) => { opener.current = document.activeElement as HTMLElement | null; fn(); };
  const onPopKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    setSel(null);
    (opener.current?.isConnected ? opener.current : mapEl.current)?.focus();
  };
  const centre = (): LatLon => {
    const c = ctx?.map.getCenter();
    return c ? [Math.round(c.lat * 1e6) / 1e6, Math.round(c.lng * 1e6) / 1e6] : HOME_AT;
  };

  /** After a form closes the page can be far down: bring "Saved" and the map under it back into view. */
  const showSaved = () => {
    setNotice(T.saved[lang]);
    requestAnimationFrame(() => requestAnimationFrame(() => noticeEl.current?.scrollIntoView({ block: "nearest" })));
  };

  // ---- member saves ----
  const saveMine = async (body: Record<string, unknown>, id: string | undefined) => {
    setBusy(true); setError("");
    const r = await myPost(body);
    setBusy(false);
    if (!r.ok) { setError(mapError(r.error, lang)); return; }
    const place = r.data.place as MyPlace | undefined;
    if (place) mine.change((list) => (id ? list.map((p) => (p.id === id ? place : p)) : [place, ...list]));
    else mine.reload();
    stop();
    showSaved();
  };
  const deleteMine = (p: MyPlace) => setAsk({
    title: T.delMineTitle[lang],
    text: p.name,
    run: async () => {
      const r = await myPost({ action: "delete", id: p.id });
      if (!r.ok && r.error !== "not_found") { setNotice(mapError(r.error, lang)); return; }
      mine.change((list) => list.filter((x) => x.id !== p.id));
      setSel(null); setNotice(T.deleted[lang]);
    },
  });
  const renameMine = (p: MyPlace) => begin({ k: "myForm", id: p.id, at: [p.lat, p.lon], name: p.name, note: p.note });
  const moveMine = (p: MyPlace) => { begin({ k: "myMove", id: p.id, at: [p.lat, p.lon] }); ctx?.map.panTo([p.lat, p.lon]); };

  // ---- admin saves ----
  const upsert = (f: MapFeature) => setFeatures((all) => [...all.filter((x) => x.id !== f.id), f]);
  const drop = (id: string) => setFeatures((all) => all.filter((x) => x.id !== id));
  /** The place's own fields as stored (mergeMap fills a missing name from the other language; do not save that). */
  const fieldsOf = (id: string): PlaceFields | null => {
    const f = features.find((x) => x.id === id && !x.hidden && x.lat !== null && x.lon !== null);
    if (f) return { nameFa: f.nameFa, nameEn: f.nameEn, cat: f.cat, status: f.status, noteFa: f.noteFa, noteEn: f.noteEn, lat: f.lat!, lon: f.lon! };
    const p = placeById(id);
    return p ? { nameFa: p.fa, nameEn: p.en, cat: p.cat, status: p.status, noteFa: "", noteEn: "", lat: p.lat, lon: p.lon } : null;
  };

  const save = async (action: "save_place" | "save_road", id: string | undefined, fields: PlaceFields | RoadFields): Promise<string> => {
    const r = await adminCall("map", { action, ...(id ? { id } : {}), fields });
    if (!r.ok) return r.error;
    const f = r.data.feature as MapFeature | undefined;
    if (f) upsert(f);
    return "";
  };
  const saveForm = async (action: "save_place" | "save_road", id: string | undefined, fields: PlaceFields | RoadFields) => {
    setBusy(true); setError("");
    const err = await save(action, id, fields);
    setBusy(false);
    if (err) { setError(mapError(err, lang)); return; }
    if (action === "save_place" && "cat" in fields) setCats((c) => new Set([...c, fields.cat]));
    if (id) setMoves((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
    stop();
    showSaved();
  };
  const saveMoves = async () => {
    setBusy(true); setError(""); setNotice("");
    for (const [id, [lat, lon]] of Object.entries(moves)) {
      const fields = fieldsOf(id);
      const err = fields ? await save("save_place", id, { ...fields, lat, lon }) : "not_found";
      if (err) { setBusy(false); setError(mapError(err, lang)); return; } // the rest stay moved, to save again or cancel
      setMoves((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
    }
    setBusy(false);
    setNotice(T.saved[lang]);
  };
  const removeFeature = (action: "delete" | "restore", id: string, title: string, text: string) => setAsk({
    title, text,
    run: async () => {
      const r = await adminCall("map", { action, id });
      if (!r.ok && r.error !== "not_found") { setNotice(mapError(r.error, lang)); return; }
      const shipped = action === "delete" && SHIPPED_ID.test(id) ? placeById(id) : undefined;
      if (shipped) upsert({ id, kind: "place", nameFa: shipped.fa, nameEn: shipped.en, cat: shipped.cat, status: shipped.status, noteFa: "", noteEn: "", lat: shipped.lat, lon: shipped.lon, path: null, hidden: true });
      else drop(id);
      setMoves((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
      setSel(null); setNotice(action === "delete" ? T.deleted[lang] : T.saved[lang]);
    },
  });
  const leave = () => { setLeaving(false); setEdit(false); setMoves({}); stop(); };
  const toggleEdit = async () => {
    if (unsaved) { setLeaving(true); return; }
    setError(""); setNotice("");
    if (edit && moved > 0) { setAsk({ title: T.discardTitle[lang], text: `${T.moved[lang]}: ${moved.toLocaleString(lang)}`, run: async () => leave() }); return; }
    if (edit) { leave(); return; }
    setBusy(true);
    const r = await adminCall("map", { action: "list" });
    setBusy(false);
    if (!r.ok) { setError(mapError(r.error, lang)); return; }
    if (Array.isArray(r.data.features)) setFeatures(r.data.features as MapFeature[]);
    stop(); setEdit(true);
  };

  const runAsk = async () => {
    if (!ask) return;
    setBusy(true);
    await ask.run();
    setBusy(false); setAsk(null);
  };

  const cancelBtn = <button type="button" className="btn btn--ghost" onClick={stop} disabled={busy}>{T.cancel[lang]}</button>;
  const picking = tool.k === "pickMy" || tool.k === "pickPlace";
  const otherName = (p: { fa: string; en: string }) => (lang === "fa" ? p.fa : p.en);
  // Without Leaflet the popups cannot open. Keep their public notes beside the names.
  const note = (p: { noteFa: string; noteEn: string }) => lang === "fa" ? p.noteFa || p.noteEn : p.noteEn || p.noteFa;
  const listId = `${uid}-list`;

  return (
    <section className={full ? "sm sm--full" : "sm"} aria-label={T.label[lang]} ref={box}>
      <div className="sm-toolbar">
        <div className="sm-row" role="group" aria-label={T.base[lang]}>
          {(["satellite", "streets"] as const).map((b) => <button key={b} type="button" className="sm-chip" aria-pressed={base === b} onClick={() => setBase(b)}>{T[b][lang]}</button>)}
        </div>
        {/* phones: layers and categories are folded, so the map is on the first screen */}
        <div className="sm-row sm-phone">
          <button type="button" className="sm-chip" aria-expanded={more} aria-controls={`${uid}-layers ${uid}-cats`} onClick={() => setMore((o) => !o)}>{T.fold[lang]} <span aria-hidden="true">{more ? "−" : "+"}</span></button>
          <a className="sm-link" href={`#${listId}`} onClick={(e) => { e.preventDefault(); const el = document.getElementById(`${uid}-q`); el?.scrollIntoView({ block: "center" }); el?.focus({ preventScroll: true }); }}>{T.toList[lang]}</a>
        </div>
        <div id={`${uid}-layers`} className={more ? "sm-row sm-fold is-open" : "sm-row sm-fold"} role="group" aria-label={T.layers[lang]}>
          <label className="sm-check"><input type="checkbox" checked={roadsOn} onChange={(e) => setRoadsOn(e.target.checked)} /> {T.roads[lang]}</label>
          <label className="sm-check"><input type="checkbox" checked={tracksOn} onChange={(e) => setTracksOn(e.target.checked)} /> {T.tracks[lang]}</label>
        </div>
        <div id={`${uid}-cats`} className={more ? "sm-row sm-row--cats sm-fold is-open" : "sm-row sm-row--cats sm-fold"} role="group" aria-label={T.cats[lang]}>
          {CATS.map((c) => (
            <button key={c} type="button" className="sm-chip" aria-pressed={cats.has(c)} onClick={() => setCats((s) => { const n = new Set(s); if (!n.delete(c)) n.add(c); return n; })}>{PLACE_CATS[c][lang]}</button>
          ))}
        </div>
        <div className="sm-row">
          {userId && <button type="button" className="btn btn--primary" onClick={() => begin({ k: "pickMy" })}>{T.addPin[lang]}</button>}
          {ready && !userId && <Link className="btn btn--ghost" href={loginHref(lang, `/${lang}/map`)} onClick={() => rememberNext(`/${lang}/map`)}>{T.login[lang]}</Link>}
          {admin && <button type="button" className="btn btn--ghost" aria-pressed={edit} disabled={busy} onClick={() => void toggleEdit()}>{edit ? T.editDone[lang] : T.editMap[lang]}</button>}
        </div>
      </div>

      {edit && (
        <div className="sm-bar">
          <p>{T.editHint[lang]}</p>
          <div className="sm-row">
            <button type="button" className="btn btn--primary" onClick={() => begin({ k: "pickPlace" })}>{T.addPlace[lang]}</button>
            <button type="button" className="btn btn--primary" onClick={() => begin({ k: "draw", points: [] })}>{T.drawRoad[lang]}</button>
          </div>
          {moved > 0 && (
            <div className="sm-row">
              <span>{T.moved[lang]}: {moved.toLocaleString(lang)}</span>
              <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void saveMoves()}>{busy ? T.saving[lang] : T.save[lang]}</button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => { setMoves({}); setError(""); }}>{T.cancel[lang]}</button>
            </div>
          )}
          {removed.length > 0 && (
            <details>
              <summary>{T.removed[lang]} ({removed.length.toLocaleString(lang)})</summary>
              <ul className="sm-removed">
                {removed.map((p) => (
                  <li key={p.id}>
                    <Words text={otherName(p)} />
                    <button type="button" className="sm-link" onClick={() => removeFeature("restore", p.id, T.restoreTitle[lang], otherName(p))}>{T.restore[lang]}</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {/* Instructions for the current tool, above the map so they are seen while tapping */}
      {(picking || tool.k === "myMove" || tool.k === "draw" || tool.k === "points") && (
        <div className="sm-bar" role="status" ref={toolBar}>
          {picking && (
            <>
              <p>{T.tapMap[lang]}</p>
              <div className="sm-row"><button type="button" className="btn btn--primary" onClick={() => tap(centre())}>{T.useCentre[lang]}</button>{cancelBtn}</div>
            </>
          )}
          {tool.k === "myMove" && (
            <>
              <p>{T.tapMove[lang]}</p>
              <div className="sm-row">
                <button type="button" className="btn btn--primary" disabled={busy} onClick={() => { const p = mine.places.find((x) => x.id === tool.id); if (p) void saveMine({ action: "update", id: p.id, name: p.name, note: p.note, lat: tool.at[0], lon: tool.at[1] }, p.id); }}>{busy ? T.saving[lang] : T.save[lang]}</button>
                <button type="button" className="btn btn--ghost" onClick={() => tap(centre())} disabled={busy}>{T.useCentre[lang]}</button>
                {cancelBtn}
              </div>
            </>
          )}
          {tool.k === "draw" && (
            <>
              <p>{T.drawHint[lang]} ({tool.points.length.toLocaleString(lang)} {T.points[lang]})</p>
              <div className="sm-row">
                <button type="button" className="btn btn--ghost" onClick={() => tap(centre())}>{T.addCentre[lang]}</button>
                <button type="button" className="btn btn--ghost" disabled={!tool.points.length} onClick={() => setTool({ k: "draw", points: tool.points.slice(0, -1) })}>{T.undo[lang]}</button>
                <button type="button" className="btn btn--primary" disabled={tool.points.length < 2} onClick={() => begin({ k: "roadForm", points: tool.points, fields: NO_ROAD })}>{T.finish[lang]}</button>
                {cancelBtn}
              </div>
            </>
          )}
          {tool.k === "points" && (
            <>
              <p>{T.dragPoints[lang]}</p>
              <div className="sm-row">
                <button type="button" className="btn btn--primary" disabled={busy} onClick={() => { const r = features.find((x) => x.id === tool.id); if (r) void saveForm("save_road", r.id, { nameFa: r.nameFa, nameEn: r.nameEn, noteFa: r.noteFa, noteEn: r.noteEn, path: tool.points }); }}>{busy ? T.saving[lang] : T.save[lang]}</button>
                {cancelBtn}
              </div>
            </>
          )}
          {error && <p className="sm-bad" role="alert">{error}</p>}
        </div>
      )}
      {error && (tool.k === "none") && <p className="sm-bad" role="alert">{error}</p>}
      <p className="sm-notice" role="status" aria-live="polite" ref={noticeEl}>{notice}</p>

      <div className="sm-body">
        <div className="sm-main">
          <a className="sr-only sm-skip" href={`#${listId}`} onClick={(e) => { e.preventDefault(); document.getElementById(listId)?.focus(); }}>{T.toList[lang]}</a>
          {failed && <p className="notice" role="alert">{T.loadFail[lang]}</p>}
          {/* Leaflet adds its own classes to the map element, so React must never rewrite that className: state goes on the wrapper. */}
          <div className={["sm-stage", picking || drawing ? "sm-pick" : "", tool.k !== "none" ? "sm-busy" : ""].filter(Boolean).join(" ")}>
            <div ref={mapEl} className="sm-map" dir="ltr" role="region" aria-label={T.label[lang]} />
            <button type="button" className="sm-full" onClick={() => setFull(!full)}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d={full ? "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" : "M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"} />
              </svg>
              {full ? T.fullExit[lang] : T.full[lang]}
            </button>
          </div>
          {userId && (
            <ul className="sm-legend">
              <li><span className="sm-key sm-key--mine" aria-hidden="true" />{T.legendMine[lang]}</li>
            </ul>
          )}
          <p className="sm-credit">{T.credit[lang]}</p>

          <div ref={panel}>
            {tool.k === "myForm" && (
              <MyForm key={tool.id ?? "new"} lang={lang} busy={busy} error={error} onCancel={stop} title={tool.id ? T.rename[lang] : T.newPin[lang]} initial={{ name: tool.name, note: tool.note }}
                onSave={({ name, note }) => void saveMine({ action: tool.id ? "update" : "add", ...(tool.id ? { id: tool.id } : {}), name, note, lat: tool.at[0], lon: tool.at[1] }, tool.id)} />
            )}
            {tool.k === "placeForm" && (
              <PlaceForm key={tool.id ?? "new"} lang={lang} busy={busy} error={error} onCancel={stop} title={tool.id ? T.edit[lang] : T.newPlace[lang]} initial={tool.fields}
                pos={{ lat: tool.at[0], lon: tool.at[1] }} onPos={(p) => setTool({ ...tool, at: [p.lat, p.lon] })} onSave={(f) => void saveForm("save_place", tool.id, f)} />
            )}
            {tool.k === "roadForm" && (
              <RoadForm key={tool.id ?? "new"} lang={lang} busy={busy} error={error} onCancel={stop} title={tool.id ? T.editName[lang] : T.newRoad[lang]} initial={tool.fields}
                onSave={(f) => void saveForm("save_road", tool.id, { ...f, path: tool.points })} />
            )}
          </div>
        </div>

        <div className="sm-side">
          {userId && (
            <section aria-labelledby={`${uid}-mine`}>
              <h2 id={`${uid}-mine`} className="sm-h">{T.mine[lang]}</h2>
              <p className="field-hint">{T.onlyYou[lang]}</p>
              {mine.error && (
                <p className="sm-bad" role="alert">{mapError(mine.error, lang)} <button type="button" className="sm-link" onClick={mine.reload}>{T.retry[lang]}</button></p>
              )}
              {mine.loaded && !mine.error && mine.places.length === 0 && <p className="field-hint">{T.noMine[lang]}</p>}
              {mine.places.length > 0 && (
                <ul className="sm-list sm-list--mine">
                  {mine.places.map((p) => (
                    <li key={p.id}>
                      <Words text={p.name} className="sm-list__name" />
                      <span className="sm-list__acts">
                        <button type="button" className="sm-link" onClick={() => fromList(() => { flyTo([p.lat, p.lon], { k: "my", id: p.id }); mapEl.current?.scrollIntoView({ block: "nearest" }); requestAnimationFrame(() => popBody.current?.focus({ preventScroll: true })); })}>{T.go[lang]}<span className="sr-only">: {p.name}</span></button>
                        <button type="button" className="sm-link" onClick={() => renameMine(p)}>{T.rename[lang]}<span className="sr-only">: {p.name}</span></button>
                        <button type="button" className="sm-link" onClick={() => moveMine(p)}>{T.move[lang]}<span className="sr-only">: {p.name}</span></button>
                        <button type="button" className="sm-link" onClick={() => deleteMine(p)}>{T.del[lang]}<span className="sr-only">: {p.name}</span></button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section aria-labelledby={`${uid}-places`}>
            <h2 id={`${uid}-places`} className="sm-h">{T.places[lang]}</h2>
            <div className="field">
              <label className="label" htmlFor={`${uid}-q`}>{T.search[lang]}</label>
              <input id={`${uid}-q`} className="input" type="search" dir="auto" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <p className="sr-only" role="status">{q ? listed.length.toLocaleString(lang) : ""}</p>
            {listed.length === 0 && <p className="field-hint">{T.none[lang]}</p>}
            <ul id={listId} className="sm-list sm-list--scroll" tabIndex={-1}>
              {listed.map((p) => (
                <li key={p.id}>
                  <button type="button" className="sm-item" aria-current={sel?.k === "place" && sel.id === p.id ? "true" : undefined} onClick={() => fromList(() => goPlace(p, true))}>
                    <Words text={otherName(p)} className="sm-list__name" />
                    <span className="sm-list__meta">
                      {PLACE_CATS[p.cat][lang]}
                    </span>
                  </button>
                  {note(p) && <noscript><Words text={note(p)} /></noscript>}
                </li>
              ))}
            </ul>
          </section>

          {roads.length > 0 && (
            <section aria-labelledby={`${uid}-roads`}>
              <h2 id={`${uid}-roads`} className="sm-h">{T.roadList[lang]}</h2>
              <ul className="sm-list">
                {roads.map((r) => (
                  <li key={r.id}>
                    <button type="button" className="sm-item" onClick={() => fromList(() => { const at = r.path[Math.floor(r.path.length / 2)]; flyTo(at, { k: "road", id: r.id, at }, 14); mapEl.current?.scrollIntoView({ block: "nearest" }); requestAnimationFrame(() => popBody.current?.focus({ preventScroll: true })); })}>
                      <Words text={otherName(r)} className="sm-list__name" />
                    </button>
                    {note(r) && <noscript><Words text={note(r)} /></noscript>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {popEl && sel && createPortal(
        <div ref={popBody} className="sm-pop" dir={dirOf(lang)} lang={lang} tabIndex={-1} onKeyDown={onPopKey}>
          {selPlace && (
            <PlacePopup place={selPlace} lang={lang}>
              {userId && !edit && <div className="sm-pop__acts"><button type="button" className="sm-link" onClick={() => begin({ k: "myForm", at: [selPlace.lat, selPlace.lon], name: otherName(selPlace), note: "" })}>{T.addToMine[lang]}</button></div>}
              {edit && (
                <div className="sm-pop__acts">
                  <button type="button" className="sm-link" onClick={() => { const fields = fieldsOf(selPlace.id); if (fields) begin({ k: "placeForm", id: selPlace.id, at: moves[selPlace.id] ?? [selPlace.lat, selPlace.lon], fields }); }}>{T.edit[lang]}</button>
                  <button type="button" className="sm-link" onClick={() => removeFeature("delete", selPlace.id, T.delPlaceTitle[lang], `${otherName(selPlace)} — ${SHIPPED_ID.test(selPlace.id) ? T.delShipped[lang] : T.delForGood[lang]}`)}>{T.del[lang]}</button>
                  {SHIPPED_ID.test(selPlace.id) && features.some((f) => f.id === selPlace.id) && <button type="button" className="sm-link" onClick={() => removeFeature("restore", selPlace.id, T.restoreTitle[lang], T.restoreText[lang])}>{T.restore[lang]}</button>}
                </div>
              )}
            </PlacePopup>
          )}
          {selMine && (
            <MyPopup place={selMine} lang={lang}>
              <div className="sm-pop__acts">
                <button type="button" className="sm-link" onClick={() => renameMine(selMine)}>{T.rename[lang]}</button>
                <button type="button" className="sm-link" onClick={() => moveMine(selMine)}>{T.move[lang]}</button>
                <button type="button" className="sm-link" onClick={() => deleteMine(selMine)}>{T.del[lang]}</button>
              </div>
            </MyPopup>
          )}
          {selRoad && (
            <RoadPopup road={selRoad} lang={lang}>
              {edit && (
                <div className="sm-pop__acts">
                  <button type="button" className="sm-link" onClick={() => { const f = features.find((x) => x.id === selRoad.id); if (f) begin({ k: "roadForm", id: f.id, points: selRoad.path, fields: { nameFa: f.nameFa, nameEn: f.nameEn, noteFa: f.noteFa, noteEn: f.noteEn } }); }}>{T.editName[lang]}</button>
                  <button type="button" className="sm-link" onClick={() => begin({ k: "points", id: selRoad.id, points: selRoad.path })}>{T.editPoints[lang]}</button>
                  <button type="button" className="sm-link" onClick={() => removeFeature("delete", selRoad.id, T.delRoadTitle[lang], `${otherName(selRoad)} — ${T.delForGood[lang]}`)}>{T.del[lang]}</button>
                </div>
              )}
            </RoadPopup>
          )}
        </div>,
        popEl,
      )}
      <ConfirmDialog lang={lang} open={!!ask} title={ask?.title ?? ""} text={ask?.text ?? ""} confirmLabel={T.yes[lang]} busy={busy} onConfirm={() => void runAsk()} onCancel={() => setAsk(null)} />
      <DiscardDialog lang={lang} open={leaving} onCancel={() => setLeaving(false)} onDiscard={leave} />
    </section>
  );
}
