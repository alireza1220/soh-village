// What admins change on the public map, and how it merges with the places shipped in map-places.ts. Pure TypeScript.
// Public read (anon): GET rest/v1/public_map_features?select=*  — if it fails (migration 019 not run), show the shipped places.
// Admin API: POST /api/admin/map  (adminGate: admin login or the admin API key)
//   { action: "list" }                                  -> { ok, features: MapFeature[] }
//   { action: "save_place", id?, fields: PlaceFields }  -> { ok, feature }  no id = new place; a shipped id (soh-N) = replace that place
//   { action: "save_road", id?, fields: RoadFields }    -> { ok, feature }  no id = new road
//   { action: "delete", id }                            -> { ok }  a shipped place is hidden (row hidden=true); an admin-made one is deleted
//   { action: "restore", id }                           -> { ok }  shipped ids only: drop the row, so the shipped place returns as it was
// Errors: bad_fields 400 · not_found 404 · the shared admin errors.
import { MAP_PLACES, PLACE_CATS, PLACE_STATUSES, type MapPlace, type PlaceCat, type PlaceStatus } from "./map-places";

export const MAP_LIMITS = { name: 80, note: 500, points: 500, features: 2000 } as const;
export type PlaceFields = { nameFa: string; nameEn: string; cat: PlaceCat; status: PlaceStatus; noteFa: string; noteEn: string; lat: number; lon: number };
export type RoadFields = { nameFa: string; nameEn: string; noteFa: string; noteEn: string; path: [number, number][] };
export type MapFeature = {
  id: string; kind: "place" | "road"; nameFa: string; nameEn: string; cat: PlaceCat; status: PlaceStatus;
  noteFa: string; noteEn: string; lat: number | null; lon: number | null; path: [number, number][] | null; hidden: boolean;
};
export type ShownPlace = MapPlace & { noteFa: string; noteEn: string };
export type ShownRoad = { id: string; fa: string; en: string; noteFa: string; noteEn: string; path: [number, number][] };

export const SHIPPED_ID = /^soh-[0-9]{1,4}$/;
const num = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;
export const isLat = (v: unknown): v is number => num(v, 90);
export const isLon = (v: unknown): v is number => num(v, 180);
export const isPath = (v: unknown): v is [number, number][] =>
  Array.isArray(v) && v.length >= 2 && v.length <= MAP_LIMITS.points && v.every((p) => Array.isArray(p) && p.length === 2 && isLat(p[0]) && isLon(p[1]));
export const isCat = (v: unknown): v is PlaceCat => typeof v === "string" && Object.hasOwn(PLACE_CATS, v);
export const isStatus = (v: unknown): v is PlaceStatus => typeof v === "string" && (PLACE_STATUSES as readonly string[]).includes(v);

const str = (v: unknown) => (typeof v === "string" ? v : "");
/** Row of map_features (or of the public view) -> MapFeature. */
export function featureFromRow(r: Record<string, unknown>): MapFeature {
  return {
    id: str(r.id), kind: r.kind === "road" ? "road" : "place", nameFa: str(r.name_fa), nameEn: str(r.name_en),
    cat: isCat(r.cat) ? r.cat : "local", status: isStatus(r.status) ? r.status : "confirmed", noteFa: str(r.note_fa), noteEn: str(r.note_en),
    lat: isLat(r.lat) ? r.lat : null, lon: isLon(r.lon) ? r.lon : null, path: isPath(r.path) ? r.path : null, hidden: r.hidden === true,
  };
}

/** The shipped places with the admins' changes applied, then their new places; and their roads. */
export function mergeMap(features: readonly MapFeature[]): { places: ShownPlace[]; roads: ShownRoad[] } {
  const byId = new Map(features.map((f) => [f.id, f]));
  const toPlace = (f: MapFeature): ShownPlace[] =>
    f.hidden || f.kind !== "place" || f.lat === null || f.lon === null ? [] :
    [{ id: f.id, fa: f.nameFa || f.nameEn, en: f.nameEn || f.nameFa, cat: f.cat, status: f.status, noteFa: f.noteFa, noteEn: f.noteEn, lat: f.lat, lon: f.lon }];
  const shipped = MAP_PLACES.flatMap((p) => { const f = byId.get(p.id); return f ? toPlace(f) : [{ ...p, noteFa: "", noteEn: "" }]; });
  const added = features.filter((f) => !SHIPPED_ID.test(f.id)).flatMap(toPlace);
  const roads = features.flatMap((f) => (f.kind === "road" && !f.hidden && f.path ? [{ id: f.id, fa: f.nameFa || f.nameEn, en: f.nameEn || f.nameFa, noteFa: f.noteFa, noteEn: f.noteEn, path: f.path }] : []));
  return { places: [...shipped, ...added], roads };
}
