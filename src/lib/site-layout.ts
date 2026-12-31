// SHARED CONTRACT: what admins changed about the order and visibility of section pages (migration 021): hide, show elsewhere, move.
// Tables public.site_placements (one row per card or page block that differs from the code) and public.site_orders (one row per saved
// ordering); public views public.public_site_placements / public_site_orders. Pure TypeScript (browser + server).
//   item keys   card written in the code "<section>/<title slug>", admin place "p:<id>" (place-keys.ts), page block "<section>/_<kind>-<name>"
//   list keys   "lead|<page>" and "main|<page>" blocks | "cards|<block key>" cards of one block | "band|<page>" photo band above or below
//               "photos|<page>/_photos" photo sets of a page's band | "photos|<card key>" photo sets inside a card
//               "photos|<category key>" photo sets under a headed group (membership AND order, see categoriesOf)
// Only differences are stored: a key that is in no list keeps its default spot after the listed ones, so new items never disappear.
import { PLACE_KEY_RE, slugOf, staticCardKey } from "@/lib/place-keys";
import type { L } from "@/lib/i18n";
import type { Block } from "@/lib/site";

export const LAYOUT_TAG = "site-layout";
export const HOME_PAGE = "home";
export const PLACEMENT_COLUMNS = "item_key,also_in,hidden_in";
export const ORDER_COLUMNS = "list_key,keys";

export type Placement = { alsoIn: string[]; hiddenIn: string[] };
export type Layout = { placements: Record<string, Placement>; orders: Record<string, string[]> };
export const EMPTY_LAYOUT: Layout = { placements: {}, orders: {} };

export const BLOCK_KEY_RE = /^[a-z0-9-]{2,40}\/_[a-z0-9-]{1,70}$/;
export const isItemKey = (v: unknown): v is string => typeof v === "string" && (PLACE_KEY_RE.test(v) || BLOCK_KEY_RE.test(v));
export const LIST_KEY_RE = /^(lead|main|cards|band|photos)\|[A-Za-z0-9:/._-]{2,130}$/;
export const ORDER_ENTRY_RE = /^[A-Za-z0-9:/._-]{1,130}$/;
export const ORDER_MAX = 1000;

const strings = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
export function layoutFromRows(placements: Record<string, unknown>[], orders: Record<string, unknown>[]): Layout {
  return {
    placements: Object.fromEntries(placements.map((r) => [String(r.item_key), { alsoIn: strings(r.also_in), hiddenIn: strings(r.hidden_in) }])),
    orders: Object.fromEntries(orders.map((r) => [String(r.list_key), strings(r.keys)])),
  };
}

// ---------- visibility ----------
/** The item belongs on this page: its own page, or one it was ticked for (also when it is currently hidden there). */
export const isOnPage = (layout: Layout, key: string, home: string, page: string): boolean => page === home || !!layout.placements[key]?.alsoIn.includes(page);
export const isHiddenOn = (layout: Layout, key: string, page: string): boolean => !!layout.placements[key]?.hiddenIn.includes(page);
/** THE rule: an item shows on a page when it belongs there and is not hidden from it. */
export const isVisible = (layout: Layout, key: string, home: string, page: string): boolean => isOnPage(layout, key, home, page) && !isHiddenOn(layout, key, page);
/** The block a card sits in on its own page: where it was moved to, else its block in the code, else "More places". */
export function blockOf(layout: Layout, key: string, home: string, codeBlock?: string): string {
  if (codeBlock) return codeBlock;
  const moved = Object.entries(layout.orders).find(([list, keys]) => list.startsWith(`cards|${home}/`) && keys.includes(key));
  return moved ? moved[0].slice("cards|".length) : `${home}/_places`;
}
/** Every page visitors can see the card on, its own page first. Empty = hidden everywhere. */
export function visiblePages(layout: Layout, key: string, home: string, codeBlock?: string): string[] {
  const pages = new Set([home, ...(layout.placements[key]?.alsoIn ?? [])]);
  return [...pages].filter(page => {
    const block = page === HOME_PAGE ? "home/_highlights" : blockOf(layout, key, page, page === home ? codeBlock : undefined);
    return !isHiddenOn(layout, key, page) && !isHiddenOn(layout, block, page);
  });
}
/** May a visitor see, on `page`, a photo that belongs to this card? Not when the card is hidden there, or hidden everywhere. */
export const cardPhotoAllowed = (layout: Layout, cardKey: string, home: string, page: string, codeBlock?: string): boolean =>
  !isHiddenOn(layout, cardKey, page) && visiblePages(layout, cardKey, home, codeBlock).length > 0;
/** The new alsoIn / hiddenIn after ticking (true) or unticking (false) places. Hiding keeps the item on the page for admins. */
export function applyShow(current: Placement | undefined, home: string, changes: Record<string, boolean>): Placement {
  const also = new Set(current?.alsoIn ?? []);
  const hidden = new Set(current?.hiddenIn ?? []);
  for (const [page, on] of Object.entries(changes)) {
    if (on) { hidden.delete(page); if (page !== home) also.add(page); }
    else if (page === home || also.has(page)) hidden.add(page);
  }
  return { alsoIn: [...also], hiddenIn: [...hidden] };
}

// ---------- order ----------
/** `items` in the saved order; items the saved list does not name keep their own order after it. */
export function applyOrder<T>(items: readonly T[], keyOf: (item: T) => string, order: readonly string[] | undefined): T[] {
  if (!order?.length) return [...items];
  const at = new Map(order.map((k, i) => [k, i]));
  return items
    .map((item, i) => ({ item, rank: at.get(keyOf(item)) ?? order.length + i }))
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.item);
}
/** The list with the entries at i and j exchanged. */
export function swapped<T>(list: readonly T[], i: number, j: number): T[] {
  const out = [...list];
  if (i >= 0 && j >= 0 && i < out.length && j < out.length) [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/**
 * The cards of each block of one page, in order. `native` = the block a code card is written in (it stays in it); the others
 * (admin places, cards shown here from another page) sit in "More places" until moved into a block.
 */
export function arrangeCards<T extends { key: string; native: string | null }>(layout: Layout, containers: readonly string[], fallback: string, cards: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>(containers.map((c) => [c, []]));
  if (!out.has(fallback)) out.set(fallback, []);
  for (const card of cards) {
    const block = card.native ?? containers.find((c) => layout.orders[`cards|${c}`]?.includes(card.key)) ?? fallback;
    (out.get(block) ?? out.get(fallback)!).push(card);
  }
  for (const [block, list] of out) out.set(block, applyOrder(list, (c) => c.key, layout.orders[`cards|${block}`]));
  return out;
}

/** The lists to save for "move up" (-1) / "move down" (1) of one card, or null when it cannot move further. */
export function moveCard<T extends { key: string; native: string | null }>(lists: Map<string, T[]>, order: readonly string[], block: string, key: string, dir: -1 | 1): Record<string, string[]> | null {
  const keys = (lists.get(block) ?? []).map((c) => c.key);
  const i = keys.indexOf(key);
  if (i < 0) return null;
  if (i + dir >= 0 && i + dir < keys.length) return { [`cards|${block}`]: swapped(keys, i, i + dir) };
  if (lists.get(block)![i].native) return null;
  const next = order[order.indexOf(block) + dir];
  if (order.indexOf(block) < 0 || !next) return null;
  const target = (lists.get(next) ?? []).map((c) => c.key);
  return { [`cards|${block}`]: keys.filter((k) => k !== key), [`cards|${next}`]: dir < 0 ? [...target, key] : [key, ...target] };
}

// ---------- page blocks ----------
type Cards = Extract<Block, { t: "cards" }>;
type Links = Extract<Block, { t: "links" }>;
/** One movable, hideable piece of a section page: a block, or one headed group of a card or link block. */
export type Unit = { key: string; /** the block of site.ts it comes from */ source: Block; /** same, narrowed to this group */ block: Block; heading?: L; name: L };

/** Splits card entries by the block's `groups` (English titles); anything not named stays at the end. */
export function grouped<T>(entries: T[], block: Cards, titleOf: (e: T) => string): { title?: L; items: T[] }[] {
  if (!block.groups) return [{ items: entries }];
  const out: { title?: L; items: T[] }[] = block.groups.map((g) => ({ title: g.title, items: g.items.flatMap((t) => entries.filter((e) => titleOf(e) === t)) }));
  const named = new Set(block.groups.flatMap((g) => g.items));
  const rest = entries.filter((e) => !named.has(titleOf(e)));
  if (rest.length) out.push({ items: rest });
  return out.filter((g) => g.items.length > 0);
}

export function hostOf(url: string) {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return url; }
}

/** Splits a link list by the block's `groups` (host names); the group with no hosts takes the rest. */
export function linkGroups(block: Links): { title?: L; items: Links["items"] }[] {
  const groups = block.groups;
  if (!groups) return [{ items: block.items }];
  const match = (url: string, hosts: string[]) => hosts.some((h) => hostOf(url) === h || hostOf(url).endsWith(`.${h}`));
  return groups
    .map((g) => ({ title: g.title, items: block.items.filter((l) => (g.hosts.length ? match(l.url, g.hosts) : !groups.some((o) => match(l.url, o.hosts)))) }))
    .filter((g) => g.items.length > 0);
}

const first = (text: string, words = 6) => text.split(/\s+/).slice(0, words).join(" ");
const KIND: Record<Block["t"], L> = {
  p: { fa: "متن", en: "Text" }, h: { fa: "عنوان", en: "Heading" }, cards: { fa: "کارت‌ها", en: "Cards" }, tags: { fa: "فهرست", en: "List" },
  links: { fa: "پیوندها", en: "Links" }, dl: { fa: "مشخصات", en: "Facts" }, table: { fa: "جدول", en: "Table" }, notice: { fa: "یادداشت", en: "Notice" },
};

/**
 * The units of a section. A key is made from the block's kind and its own title or first words, never its position,
 * so editing or adding another block keeps the saved choices. Rewording that title / those words resets this one block.
 */
export function sectionUnits(slug: string, blocks: readonly Block[]): Unit[] {
  const out: Unit[] = [];
  const used = new Set<string>();
  const add = (source: Block, block: Block, hint: string, heading: L | undefined, label?: L) => {
    const base = `_${source.t}${hint ? `-${slugOf(hint)}` : ""}`.slice(0, 66).replace(/-+$/, "");
    let key = `${slug}/${base}`;
    for (let n = 2; used.has(key); n++) key = `${slug}/${base}-${n}`;
    used.add(key);
    const kind = KIND[source.t];
    const named = heading ?? label;
    out.push({ key, source, block, heading, name: named ? { fa: `${kind.fa}: ${named.fa}`, en: `${kind.en}: ${named.en}` } : kind });
  };
  for (const b of blocks) {
    switch (b.t) {
      case "cards":
        for (const g of grouped(b.items, b, (c) => c.title.en)) add(b, { ...b, items: g.items }, g.title?.en ?? b.tocLabel?.en ?? "", g.title, b.tocLabel ?? g.items[0]?.title);
        break;
      case "links":
        for (const g of linkGroups(b)) add(b, { t: "links", items: g.items }, g.title?.en ?? "", g.title, g.items[0]?.name);
        break;
      case "p": add(b, b, first(b.text.en), undefined, { fa: `${first(b.text.fa, 4)}…`, en: `${first(b.text.en, 4)}…` }); break;
      case "h": add(b, b, b.text.en, undefined, b.text); break;
      case "tags": add(b, b, b.label?.en ?? "", undefined, b.label); break;
      case "notice": add(b, b, b.title.en, undefined, b.title); break;
      default: add(b, b, "", undefined);
    }
  }
  return out;
}

/** Parts of a section page that are not blocks of site.ts but can be hidden (and, in the main column, moved). */
export const PAGE_PARTS = ["_places", "_media", "_photos", "_wanted", "_related", "_dialect", "_book", "_board", "_form"] as const;
/** The home page's sections, in their default order. */
export const HOME_PARTS = ["_intro", "_quick", "_highlights", "_news", "_featured", "_events", "_ads", "_plan", "_explore", "_traditions", "_glance", "_guide", "_cta"] as const;

// ---------- photo categories ----------
// A category is a headed group of a section page. Its list "photos|<block key>" names the photo sets under that heading, in order:
// being in the list IS the membership (no other column), so a deleted photo leaves a key that nothing matches.
export type Category = { key: string; name: L };
export function categoriesOf(slug: string, blocks: readonly Block[]): Category[] {
  return sectionUnits(slug, blocks).flatMap((u) => {
    // "Nature and walks" has its heading in a block of its own; its cards carry the same words as their contents label.
    const name = u.heading ?? (u.source.t === "cards" ? u.source.tocLabel : undefined);
    return name && (u.source.t === "cards" || u.source.t === "links") ? [{ key: u.key, name }] : [];
  });
}
export const categoryList = (category: string): string => `photos|${category}`;
/** A list that holds category membership (not the order of a page's photo band or of a card's photos). */
export const isCategoryList = (list: string): boolean => /^photos\|[a-z0-9-]+\/_(?!photos$)/.test(list);
/** Every photo set that is under a category heading: of the given categories (one page's), or of any page. */
export const categorisedSets = (layout: Layout, categories?: readonly string[]): Set<string> =>
  new Set((categories ? categories.map(categoryList) : Object.keys(layout.orders).filter(isCategoryList)).flatMap((list) => layout.orders[list] ?? []));
/**
 * The new saved order after reordering only the `shown` keys: keys that are saved but not on screen now (a photo under a
 * category, say) keep their place, so they come back to it.
 */
export function reordered(saved: readonly string[] | undefined, shown: readonly string[]): string[] {
  const moving = new Set(shown);
  const queue = [...shown];
  const out = (saved ?? []).map((k) => (moving.has(k) ? queue.shift()! : k));
  return [...out, ...queue];
}
/** `keys` with `key` added at the end or taken out. Everything else stays as it was. */
export const withMember = (keys: readonly string[], key: string, on: boolean): string[] =>
  on ? (keys.includes(key) ? [...keys] : [...keys, key]) : keys.filter((k) => k !== key);
/** `keys` with `a` and `b` exchanged, or null when one of them is no longer there. */
export function exchanged(keys: readonly string[], a: string, b: string): string[] | null {
  const i = keys.indexOf(a);
  const j = keys.indexOf(b);
  return i < 0 || j < 0 ? null : swapped(keys, i, j);
}

/** Every code card of a section with the unit it is written in. */
export function codeCards(slug: string, blocks: readonly Block[]) {
  return sectionUnits(slug, blocks).flatMap((u) => (u.block.t === "cards" ? u.block.items.map((card) => ({ key: staticCardKey(slug, card.title.en), unit: u, card })) : []));
}

/** Card key -> the block it is written in, for every code card of the site. */
export const cardBlocks = (all: readonly { slug: string; blocks: readonly Block[] }[]): Record<string, string> =>
  Object.fromEntries(all.flatMap((s) => codeCards(s.slug, s.blocks).map((c) => [c.key, c.unit.key])));

/** DOM id of a card, used by the "on this page" links and the Share button. */
export const anchorOf = (key: string): string => (key.startsWith("p:") ? `place-${key.slice(2)}` : `card-${key.replace("/", "-")}`);
