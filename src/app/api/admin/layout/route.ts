import { revalidateTag } from "next/cache";
import { adminGate } from "@/lib/admin-server";
import { failure, json, sbHeaders, UUID, type Row, type Sb } from "@/lib/server-guard";
import { sectionBySlug, sections } from "@/lib/site";
import { isPersonAlias } from "@/lib/people-cards";
import { applyShow, BLOCK_KEY_RE, categoriesOf, categoryList, codeCards, exchanged, HOME_PAGE, HOME_PARTS, isCategoryList, isItemKey, LAYOUT_TAG, LIST_KEY_RE, ORDER_ENTRY_RE, ORDER_MAX, PAGE_PARTS, sectionUnits, withMember } from "@/lib/site-layout";

// POST /api/admin/layout  (admins only; login or ADMIN_API_KEY)  hide / show elsewhere / move on section pages (see src/lib/site-layout.ts).
//   { action: "show", key, changes: { <page>: true|false } } -> { ok, placement }   pages: "home" or section slugs; a block only its own page
//   { action: "order", lists: { <list key>: [keys] } }       -> { ok }              each list replaces the stored one (not the category lists)
//   { action: "category", set, changes: { <category key>: true|false } } -> { ok }   puts one photo set in / takes it out of categories
//   { action: "category-move", category, key, other }        -> { ok }              exchanges two photo sets of one category
// The two category actions change the stored list as it is NOW (never the caller's copy of it) and write only if nobody else
// wrote in between, so a stale page cannot drop another photo from a category. 409 layout_changed = try again.
// Before migration 021 both answer 503 layout_not_ready.
const PAGES: ReadonlySet<string> = new Set([HOME_PAGE, ...sections.map((s) => s.slug)]);

/** The key of an existing card or block -> its own page, "" when there is no such thing, or the 502 Response. */
async function homeOf(sb: Sb, key: string): Promise<string | Response> {
  if (key.startsWith("p:")) {
    const r = await fetch(`${sb.url}/rest/v1/site_places?select=section&id=eq.${key.slice(2)}&limit=1`, { headers: sbHeaders(sb), cache: "no-store" });
    if (!r.ok) return failure("admin_layout_place", r);
    return String(((await r.json()) as Row[])[0]?.section ?? "");
  }
  const [page, rest] = key.split("/");
  if (page === HOME_PAGE) return (HOME_PARTS as readonly string[]).includes(rest) ? page : "";
  const s = sectionBySlug(page);
  if (!s) return "";
  if (!BLOCK_KEY_RE.test(key)) return codeCards(page, s.blocks).some((c) => c.key === key) ? page : "";
  return (PAGE_PARTS as readonly string[]).includes(rest) || sectionUnits(page, s.blocks).some((u) => u.key === key) ? page : "";
}

const isCategory = (key: string): boolean => {
  const page = key.split("/")[0];
  const s = sectionBySlug(page);
  return !!s && categoriesOf(page, s.blocks).some((c) => c.key === key);
};

/** Read, change, write only if the row is still the one that was read (updated_at), else again. */
async function editList(sb: Sb, list: string, edit: (keys: string[]) => string[] | null): Promise<Response | null> {
  const headers = sbHeaders(sb);
  const write = { ...headers, "Content-Type": "application/json", Prefer: "return=representation" };
  const base = `${sb.url}/rest/v1/site_orders`;
  const one = `list_key=eq.${encodeURIComponent(list)}`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const fr = await fetch(`${base}?select=keys,updated_at&${one}&limit=1`, { headers, cache: "no-store" });
    if (fr.status === 404) return json({ error: "layout_not_ready" }, 503);
    if (!fr.ok) return failure("admin_layout_list_find", fr);
    const cur = ((await fr.json()) as Row[])[0];
    const keys = (cur?.keys as string[] | undefined) ?? [];
    const next = edit(keys);
    if (!next) break;
    if (next.join() === keys.join()) return null;
    if (next.length > ORDER_MAX) return json({ error: "category_full" }, 400);
    // always later than the version read, so two writes never carry the same stamp
    const updated_at = new Date(Math.max(Date.now(), cur ? Date.parse(String(cur.updated_at)) + 1 : 0)).toISOString();
    const res = cur
      ? await fetch(`${base}?${one}&updated_at=eq.${encodeURIComponent(String(cur.updated_at))}`, { method: "PATCH", headers: write, body: JSON.stringify({ keys: next, updated_at }), cache: "no-store" })
      : await fetch(base, { method: "POST", headers: write, body: JSON.stringify({ list_key: list, keys: next, updated_at }), cache: "no-store" });
    if (res.status === 409) continue; // someone else created the row first
    if (!res.ok) return failure("admin_layout_list_write", res);
    if (((await res.json()) as Row[]).length) return null;
  }
  return json({ error: "layout_changed" }, 409);
}

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, body: b } = ctx;
  const headers = sbHeaders(sb);
  const upsert = { ...headers, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" };
  const notReady = () => json({ error: "layout_not_ready" }, 503);
  const done = (body: object) => { revalidateTag(LAYOUT_TAG, { expire: 0 }); return json({ ok: true, ...body }); };
  try {
    if (b.action === "show") {
      if (!isItemKey(b.key) || isPersonAlias(b.key)) return json({ error: "bad_fields" }, 400);
      const key = b.key;
      const changes = b.changes;
      if (!changes || typeof changes !== "object" || Array.isArray(changes)) return json({ error: "bad_fields" }, 400);
      const entries = Object.entries(changes as Record<string, unknown>);
      if (!entries.length || entries.length > 60 || !entries.every(([p, on]) => PAGES.has(p) && typeof on === "boolean")) return json({ error: "bad_fields" }, 400);
      const home = await homeOf(sb, key);
      if (home instanceof Response) return home;
      if (!home) return json({ error: "not_found" }, 404);
      if (BLOCK_KEY_RE.test(key) && entries.some(([p]) => p !== home)) return json({ error: "bad_fields" }, 400);
      const base = `${sb.url}/rest/v1/site_placements`;
      const one = `item_key=eq.${encodeURIComponent(key)}`;
      const fr = await fetch(`${base}?select=*&${one}&limit=1`, { headers, cache: "no-store" });
      if (fr.status === 404) return notReady();
      if (!fr.ok) return failure("admin_layout_find", fr);
      const cur = ((await fr.json()) as Row[])[0];
      const next = applyShow(cur ? { alsoIn: (cur.also_in as string[]) ?? [], hiddenIn: (cur.hidden_in as string[]) ?? [] } : undefined, home, Object.fromEntries(entries) as Record<string, boolean>);
      // Nothing different from the code any more: no row.
      const res = !next.alsoIn.length && !next.hiddenIn.length
        ? await fetch(`${base}?${one}`, { method: "DELETE", headers: { ...headers, Prefer: "return=minimal" }, cache: "no-store" })
        : await fetch(`${base}?on_conflict=item_key`, { method: "POST", headers: upsert, body: JSON.stringify({ item_key: key, also_in: next.alsoIn, hidden_in: next.hiddenIn, updated_at: new Date().toISOString() }), cache: "no-store" });
      if (!res.ok) return failure("admin_layout_show", res);
      return done({ placement: next });
    }

    if (b.action === "order") {
      const lists = b.lists;
      if (!lists || typeof lists !== "object" || Array.isArray(lists)) return json({ error: "bad_fields" }, 400);
      const entries = Object.entries(lists as Record<string, unknown>);
      const ok = entries.length >= 1 && entries.length <= 4 && entries.every(([list, keys]) =>
        LIST_KEY_RE.test(list) && !isCategoryList(list) && !isPersonAlias(list.split("|")[1]) &&
        Array.isArray(keys) && keys.length <= ORDER_MAX && keys.every((k) => typeof k === "string" && ORDER_ENTRY_RE.test(k) && !isPersonAlias(k)) && new Set(keys).size === keys.length);
      if (!ok) return json({ error: "bad_fields" }, 400);
      const rows = entries.map(([list_key, keys]) => ({ list_key, keys, updated_at: new Date().toISOString() }));
      const res = await fetch(`${sb.url}/rest/v1/site_orders?on_conflict=list_key`, { method: "POST", headers: upsert, body: JSON.stringify(rows), cache: "no-store" });
      if (res.status === 404) return notReady();
      if (!res.ok) return failure("admin_layout_order", res);
      return done({});
    }
    if (b.action === "category") {
      const set = b.set;
      const changes = b.changes;
      if (typeof set !== "string" || !UUID.test(set) || !changes || typeof changes !== "object" || Array.isArray(changes)) return json({ error: "bad_fields" }, 400);
      const entries = Object.entries(changes as Record<string, unknown>);
      if (!entries.length || entries.length > 40 || !entries.every(([c, on]) => isCategory(c) && typeof on === "boolean")) return json({ error: "bad_fields" }, 400);
      if (entries.some(([, on]) => on)) {
        // only a photo set that exists can be put in a category
        const pr = await fetch(`${sb.url}/rest/v1/site_photos?select=id,group_id&or=${encodeURIComponent(`(id.eq.${set},group_id.eq.${set})`)}`, { headers, cache: "no-store" });
        if (!pr.ok) return failure("admin_layout_set", pr);
        if (!((await pr.json()) as Row[]).some((r) => (r.group_id ?? r.id) === set)) return json({ error: "not_found" }, 404);
      }
      for (const [category, on] of entries) {
        const bad = await editList(sb, categoryList(category), (keys) => withMember(keys, set, on as boolean));
        if (bad) return bad;
      }
      return done({});
    }

    if (b.action === "category-move") {
      const { category, key, other } = b;
      if (typeof category !== "string" || !isCategory(category) || typeof key !== "string" || !UUID.test(key) || typeof other !== "string" || !UUID.test(other) || key === other) return json({ error: "bad_fields" }, 400);
      const bad = await editList(sb, categoryList(category), (keys) => exchanged(keys, key, other));
      return bad ?? done({});
    }
    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("admin_layout_exception", undefined, e);
  }
}
