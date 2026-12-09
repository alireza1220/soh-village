// Stable keys for place cards, so photos can belong to a card. Pure TypeScript (browser + server).
//   a card written in the code (src/lib/site.ts): "<section slug>/<slug of its English title>"   e.g. "tourism/imamzadeh-yusuf"
//   a place an admin added (table site_places):  "p:<place id>"
export function slugOf(en: string): string {
  return en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "item";
}
export const staticCardKey = (section: string, titleEn: string): string => `${section}/${slugOf(titleEn)}`;
export const placeKeyOf = (placeId: string): string => `p:${placeId}`;
export const PLACE_KEY_RE = /^([a-z0-9-]{2,40}\/[a-z0-9-]{1,80}|p:[0-9a-f-]{36})$/;
export const isPlaceKey = (v: unknown): v is string => typeof v === "string" && PLACE_KEY_RE.test(v);
