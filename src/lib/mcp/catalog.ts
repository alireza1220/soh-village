import type { L } from "@/lib/i18n";
import { featureFromRow, isLat, isLon, mergeMap, SHIPPED_ID } from "@/lib/map-features";
import { PLACE_CATS } from "@/lib/map-places";
import { personId, personKey } from "@/lib/people-cards";
import { isPlaceKey, placeKeyOf } from "@/lib/place-keys";
import { sectionBySlug, sections } from "@/lib/site";
import { anchorOf, codeCards, HOME_PAGE, layoutFromRows, visiblePages } from "@/lib/site-layout";
import { sitePlaceFromRow } from "@/lib/site-places";

type Row = Record<string, unknown>;
export type CatalogItem = { title: L; text: L; path: string; source?: string; lat?: number; lon?: number };

// Ambiguous or missing visibility information must never restore a hidden card or pin.
function byKey(rows: Row[], field: string) {
  const result = new Map<string, Row>();
  for (const row of rows) {
    const key = row[field];
    if (typeof key !== "string" || !key || result.has(key)) throw new Error("Invalid catalog key");
    result.set(key, row);
  }
  return result;
}

const strings = (v: unknown) => Array.isArray(v) && v.every(x => typeof x === "string");
// Match arrangeCards: only current card containers can receive moved cards.
// A saved order for a renamed group no longer moves a card out of "More places".
const lists = new Set(sections.flatMap(({ slug, blocks }) => [
  ...codeCards(slug, blocks).map(({ unit }) => `cards|${unit.key}`), `cards|${slug}/_places`,
]));

export function cards(section: "people" | "tourism", places: Row[], placements: Row[], orders: Row[]): CatalogItem[] {
  for (const row of byKey(placements, "item_key").values()) {
    if (!strings(row.also_in) || !strings(row.hidden_in)) throw new Error("Invalid card visibility");
  }
  const saved = byKey(orders, "list_key");
  const current = [...lists].flatMap(key => {
    const row = saved.get(key);
    if (!row) return [];
    if (!strings(row.keys)) throw new Error("Invalid card order");
    return [row];
  });
  const layout = layoutFromRows(placements, current);
  const result: CatalogItem[] = [];
  function add(key: string, item: Omit<CatalogItem, "path">, block?: string) {
    const page = visiblePages(layout, key, section, block).find(p => p === HOME_PAGE || sectionBySlug(p));
    if (!page) return;
    result.push({ ...item, path: `/${page === HOME_PAGE ? "" : page}#${anchorOf(key)}` });
  }

  const edits = new Map<string, Omit<CatalogItem, "path">>();
  for (const [id, row] of byKey(places, "id")) {
    if (!isPlaceKey(placeKeyOf(id)) || typeof row.section !== "string") throw new Error("Invalid card");
    if (row.section !== section) continue;
    const p = sitePlaceFromRow(row);
    if (!p.titleFa && !p.titleEn) throw new Error("Missing card title");
    edits.set(id, {
      title: { fa: p.titleFa, en: p.titleEn }, text: { fa: p.textFa, en: p.textEn }, source: p.source ?? undefined,
    });
  }
  for (const { key, unit, card } of codeCards(section, sectionBySlug(section)!.blocks)) {
    // Edited biographies keep the original anchor and group, replacing every searchable field.
    const id = personId(key);
    const edit = id ? edits.get(id) : undefined;
    add(key, edit ?? { title: card.label ?? card.title, text: card.text, source: card.source }, unit.key);
  }
  for (const [id, edit] of edits) {
    if (!personKey(id)) add(placeKeyOf(id), edit);
  }
  return result;
}

export function pins(features: Row[]): CatalogItem[] {
  // Keep the public view's tombstones through the merge, even when they have no coordinates.
  for (const [id, row] of byKey(features, "id")) {
    if ((!SHIPPED_ID.test(id) && !isPlaceKey(placeKeyOf(id))) || typeof row.hidden !== "boolean" ||
        (row.kind !== "place" && row.kind !== "road")) throw new Error("Invalid map feature");
    if (!row.hidden && row.kind === "place" && (!isLat(row.lat) || !isLon(row.lon))) throw new Error("Invalid map pin");
  }
  return mergeMap(features.map(featureFromRow)).places.map(p => {
    const category = PLACE_CATS[p.cat];
    return {
      path: `/map#place=${p.id}`, title: { fa: p.fa, en: p.en }, lat: p.lat, lon: p.lon,
      text: {
        fa: [category.fa, p.noteFa || p.noteEn].filter(Boolean).join(" · "),
        en: [category.en, p.noteEn || p.noteFa].filter(Boolean).join(" · "),
      },
    };
  });
}
