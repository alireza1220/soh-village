import { fromMarkdown } from "mdast-util-from-markdown";
import { z } from "zod";
import { DIALECT_KINDS, NOT_CONFIRMED } from "@/lib/dialect";
import { dictionaryKey } from "@/lib/dialect-alphabet";
import type { L, Locale } from "@/lib/i18n";
import { nameFromSrc } from "@/lib/md-images";
import { languageUrls } from "@/lib/search-metadata";
import { cards, pins, type CatalogItem } from "./catalog";
import { readView, sharedView, waitFor, type Row } from "./public-data";

type Options = { lang: Locale; query?: string; limit: number; offset: number; kind?: string };
export type Page<T> = { total: number; results: T[] };
type Field = { words: string; name: boolean };
type Searchable = { keys: { main: Field[]; all: Field[]; readings?: Field[] }; kind?: string };
const local = (value: L, lang: Locale) => value[lang] || value[lang === "en" ? "fa" : "en"];
const link = (path: string, lang: Locale) => languageUrls(path.replace(/^\/#/, "#"))[lang];

// Keep displayed words, including code and local image captions. Never index
// Markdown destinations, reference definitions, HTML comments or hidden HTML.
function visibleText(node: ReturnType<typeof fromMarkdown>["children"][number]): string {
  if (node.type === "text" || node.type === "code" || node.type === "inlineCode") return node.value;
  if (node.type === "image" && nameFromSrc(node.url)) return node.alt ?? "";
  if ("children" in node) return node.children.map(visibleText).join(" ");
  return "";
}

function markdown(text: string) {
  return /[<>&[\]*_`\\#\n]/.test(text) ? fromMarkdown(text).children.map(visibleText).join(" ") : text;
}

// Keep word boundaries for ranking. Normalize titles and surnames only for people.
function terms(text: string, people = false) {
  const parts = text.split(/[\s\p{P}\p{S}]+/u).map(dictionaryKey).filter(Boolean);
  return people ? parts.map(t => t === "doctor" ? "dr" : t.replace(/sohy$/, "sohi")) : parts;
}

function field(parts: string[], name = false): Field {
  return { words: " " + parts.join(" ") + " ", name };
}

function fields(mainText: string[], details: string[], people = false) {
  const main = mainText.map(text => field(terms(text, people), people));
  return { main, all: [...main, ...details.map(text => field(terms(text, people)))] };
}

const latin = (s: string) => s.replace(/aa/g, "a").replace(/oo|ou/g, "u").replace(/ee/g, "i");

function clip(text: string, max = 500, query?: string) {
  const plain = text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  // Translate a folded match position back to the original string for long notes and articles.
  let at = 0;
  if (query) {
    const compact = dictionaryKey(plain);
    let remaining = compact.indexOf(dictionaryKey(query));
    if (remaining < 0) {
      const positions = terms(query).map(t => compact.indexOf(t)).filter(i => i >= 0);
      if (positions.length) remaining = Math.min(...positions);
    }
    for (const ch of plain) {
      if (remaining <= 0) break;
      remaining -= dictionaryKey(ch).length;
      at += ch.length;
    }
  }
  const start = Math.min(Math.max(0, at - 100), plain.length - max + 1);
  const end = start === plain.length - max + 1 ? plain.length : start + max - (start ? 2 : 1);
  const excerpt = plain.slice(start, end).replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, "");
  return (start ? "…" : "") + excerpt + (end < plain.length ? "…" : "");
}

function ranker(parts: string[], people = false) {
  if (!parts.length) return () => 1;
  const { words } = field(parts);
  const prefix = words.slice(0, -1);
  const fragments = parts.map(t => t.length <= 2 ? " " + t : t);
  // Allow optional spaces only inside a complete Persian expression or name.
  // Both ends must be word boundaries, even for a single joined spelling.
  const compact = parts.join("");
  const persian = /^\p{Script=Arabic}+$/u.test(compact);
  const joined = persian || (people && parts.every(t => /^[a-z]{3,}$/.test(t)))
    ? new RegExp(" " + [...compact].join(" ?") + " ", "u") : undefined;
  return (keys: Field[]) => {
    if (keys.some(k => k.words === words)) return 5;
    if (keys.some(k => k.words.includes(words))) return 4;
    if (parts.length > 1 && parts.every(t => keys.some(k => k.words.includes(" " + t + " ")))) return 3;
    if (keys.some(k => k.words.startsWith(prefix))) return 2;
    if (joined && keys.some(k => (persian || k.name) && joined.test(k.words))) return 2;
    return fragments.every(t => keys.some(k => k.words.includes(t))) ? 1 : 0;
  };
}

function select<T extends Searchable>(items: T[], { query, limit, offset, kind }: Options, people = false) {
  const parts = terms(query ?? "", people);
  const hasTitle = people && parts.includes("dr");
  const rank = ranker(parts, people);
  const matches = [];
  for (const item of items) {
    if (kind && item.kind !== kind) continue;
    const { main, all } = item.keys;
    if (hasTitle && !all.some(k => k.words.includes(" dr "))) continue;
    // Titles, Sohi spellings and meanings win ties over notes and body text.
    const direct = rank(all);
    if (direct) matches.push({ item, score: direct * 2 + Number(rank(main) === direct) });
  }
  // Decide across the entire filtered collection, before slicing the requested page.
  const fallback = !matches.length && /^[a-z]+$/.test(parts.join(""));
  if (fallback) {
    const reading = ranker(parts.map(latin));
    for (const item of items) {
      if (!item.keys.readings || (kind && item.kind !== kind)) continue;
      const score = reading(item.keys.readings);
      if (score) matches.push({ item, score });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  return { total: matches.length, results: matches.slice(offset, offset + limit).map(m => m.item), fallback };
}

// Each index is shared only within a warm instance. On reuse it nominates IDs,
// never the text to send. Re-read and re-match them against the current public view.
function indexedSearch<T extends Searchable & { id: string }>(
  view: "words" | "posts", index: (rows: Row[]) => T[],
) {
  let cache: { until: number; entries: (Searchable & { id: string })[] } | undefined;
  let loading: Promise<T[]> | undefined;
  return async (options: Options, signal: AbortSignal) => {
    if (cache && cache.until > Date.now()) {
      const { total, results, fallback } = select(cache.entries, options);
      const ids = results.map(e => e.id);
      if (!ids.length) return { total, results: [] };
      const rows = await readView(view, signal, ids);
      // The IDs already represent the requested page. Never skip the offset twice.
      const fresh = select(index(rows).filter(e => ids.includes(e.id)), { ...options, offset: 0 });
      if (fresh.total === ids.length && fresh.fallback === fallback) return { total, results: fresh.results };
      // A deletion or edit can promote another match into the requested window.
      // Refresh once instead of returning a misleading empty or partial result.
    }
    cache = undefined;
    signal.throwIfAborted();
    loading ??= sharedView(view).then(index).then(entries => {
      cache = { entries: entries.map(({ id, kind, keys }) => ({ id, kind, keys })), until: Date.now() + 60_000 };
      return entries;
    }).finally(() => { loading = undefined; });
    return select(await waitFor(loading, signal), options);
  };
}

const word = z.object({
  id: z.string(), kind: z.enum(DIALECT_KINDS), soh: z.string().min(1),
  meaning_fa: z.string(), meaning_en: z.string(), note: z.string(), confirmed: z.boolean(),
});
const words = indexedSearch("words", rows => rows.filter(r => r.status !== "removed" && r.hidden !== true).map(row => {
  const item = word.parse(row);
  const keys = {
    ...fields([item.soh, item.meaning_fa, item.meaning_en], [item.note]),
    readings: [item.soh, item.note.split("·", 1)[0]].map(s => field(terms(s).map(latin))),
  };
  return { ...item, keys };
}));

export async function searchSohi(options: Options, signal: AbortSignal) {
  const layout = await readView("dictionary", signal);
  const block = layout.find(r => r.item_key === "words/_dialect");
  if (block && z.array(z.string()).parse(block.hidden_in).includes("words")) return { total: 0, results: [] };
  const { lang } = options;
  const page = await words(options, signal);
  const results = page.results.map(w => ({
    kind: w.kind, soh: clip(w.soh), meaningFa: clip(w.meaning_fa, 500, options.query),
    meaningEn: clip(w.meaning_en, 500, options.query), note: clip(w.note, 500, options.query),
    confirmed: w.confirmed, confirmation: w.confirmed ? (lang === "fa" ? "تأییدشده" : "Confirmed") : NOT_CONFIRMED[lang],
    url: link(`/words/${w.id}`, lang),
  }));
  return { total: page.total, results };
}

const post = z.object({
  id: z.string(), kind: z.enum(["news", "blog"]), title_fa: z.string(), title_en: z.string(),
  body_fa: z.string(), body_en: z.string(), published_at: z.string().nullable(), created_at: z.string(),
});
const posts = indexedSearch("posts", rows => rows
  .filter(r => r.kind !== "book" && r.kind !== "event" && r.published !== false && r.hidden !== true)
  .map(row => {
    const p = post.parse(row);
    const publishedAt = p.published_at ?? p.created_at;
    if (!Number.isFinite(Date.parse(publishedAt)) || publishedAt.length > 48) throw new Error("Invalid date");
    const title = { fa: p.title_fa, en: p.title_en };
    const text = { fa: markdown(p.body_fa), en: markdown(p.body_en) };
    const keys = fields([title.fa, title.en], [text.fa, text.en]);
    return { id: p.id, kind: p.kind, publishedAt, title, text, keys };
  }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)));

export async function searchPosts(options: Options, signal: AbortSignal) {
  const { lang } = options;
  const page = await posts(options, signal);
  const results = page.results.map(p => ({
    kind: p.kind, title: clip(local(p.title, lang), 160), excerpt: clip(local(p.text, lang), 500, options.query),
    publishedAt: p.publishedAt, url: link(`/news/${p.id}`, lang),
  }));
  return { total: page.total, results };
}

export async function searchCatalog(section: "people" | "tourism", options: Options, signal: AbortSignal) {
  const [places, placements, orders, features] = await Promise.all([
    readView(section, signal), readView("placements", signal), readView("orders", signal),
    section === "tourism" ? readView("map", signal) : [],
  ]);
  const items: CatalogItem[] = cards(section, places, placements, orders);
  if (section === "tourism") items.push(...pins(features));
  const records = items.map(item => {
    const text = item.lat !== undefined ? item.text : { fa: markdown(item.text.fa), en: markdown(item.text.en) };
    return { ...item, text, keys: fields([item.title.fa, item.title.en], [text.fa, text.en], section === "people") };
  });
  const { lang } = options;
  const page = select(records, options, section === "people");
  const results = page.results.map(item => ({
    title: clip(local(item.title, lang), 160), excerpt: clip(local(item.text, lang), 500, options.query), url: link(item.path, lang),
    ...(item.source && { source: clip(item.source, 200) }),
    ...(item.lat !== undefined && { lat: item.lat, lon: item.lon }),
  }));
  return { total: page.total, results };
}
