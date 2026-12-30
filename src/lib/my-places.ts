// Contract for a member's own places (private). API: POST /api/my/places (route: src/app/api/my/places/route.ts) with the login token.
//   { action: "list" }                                   -> { ok, places: MyPlace[] }  newest first
//   { action: "add", name, note?, lat, lon }             -> { ok, place }
//   { action: "update", id, name, note?, lat?, lon? }    -> { ok, place }   only the member's own; else 404 not_found
//   { action: "delete", id }                             -> { ok }          only the member's own; else 404 not_found
// Errors: bad_fields 400 · too_many 400 (more than MY_PLACES.max) · the shared login / rate-limit errors.
export const MY_PLACES = { max: 100, name: 80, note: 500 } as const;
export type MyPlace = { id: string; name: string; note: string; lat: number; lon: number };
