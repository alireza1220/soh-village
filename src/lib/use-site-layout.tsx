"use client";
// The saved layout in the browser. The page starts from the server's snapshot (LayoutSeed); a fresh read replaces it.
import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { EMPTY_LAYOUT, isHiddenOn, layoutFromRows, ORDER_COLUMNS, PLACEMENT_COLUMNS, type Layout } from "@/lib/site-layout";
import { keyHeaders, publicSupabase } from "@/lib/supabase";
import type { SitePhoto } from "@/lib/site-photos";
import { PhotoSeed } from "@/lib/use-site-photos";

const EVENT = "soh-site-layout";
let fresh: Layout | null = null;
let asked = 0; // only the newest read counts, so an older answer never undoes a save
let pending = false;
const Seed = createContext<Layout | null>(null);
export const LayoutSeed = ({ layout, uploaded, children }: { layout: Layout; uploaded: SitePhoto[]; children: ReactNode }) => (
  <Seed.Provider value={layout}><PhotoSeed.Provider value={uploaded}>{children}</PhotoSeed.Provider></Seed.Provider>
);

const emit = () => window.dispatchEvent(new Event(EVENT));
export async function reloadSiteLayout(): Promise<void> {
  const sb = publicSupabase();
  if (!sb) return;
  const n = ++asked;
  pending = true;
  const rows = async (query: string) => {
    const r = await fetch(`${sb.url}/rest/v1/${query}`, { headers: keyHeaders(sb.anon), cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as Record<string, unknown>[];
  };
  try {
    const [p, o] = await Promise.all([rows(`public_site_placements?select=${PLACEMENT_COLUMNS}&limit=1000`), rows(`public_site_orders?select=${ORDER_COLUMNS}&limit=1000`)]);
    if (n !== asked) return;
    fresh = layoutFromRows(p, o);
    emit();
  } catch {
    // not set up yet or unreachable: keep what the page has
  } finally {
    if (n === asked) pending = false;
  }
}
/** Shows a change at once, before the server has answered. */
export function patchLayout(base: Layout, patch: Partial<Layout>) {
  const cur = fresh ?? base;
  asked++; // drop any read that started before this change
  fresh = { placements: { ...cur.placements, ...patch.placements }, orders: { ...cur.orders, ...patch.orders } };
  emit();
}

/** Puts back what was there before a change the server refused. */
export function restoreLayout(layout: Layout) {
  asked++;
  fresh = layout;
  emit();
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

export function useSiteLayout(): Layout {
  const seed = useContext(Seed);
  const now = useSyncExternalStore(subscribe, () => fresh, () => null);
  useEffect(() => { if (!pending) void reloadSiteLayout(); }, []);
  return now ?? seed ?? EMPTY_LAYOUT;
}

/** The page being shown, the block each code card is written in and its photo categories (set by PageProvider, read by the photos). */
export const CardScope = createContext<{ page: string; blocks: Record<string, string>; categories?: string[] } | null>(null);
export const useCardScope = () => useContext(CardScope);

/** For visitors: is the posting form of this board hidden? Then links to it are left out. */
export function useFormHidden(): (board: string) => boolean {
  const layout = useSiteLayout();
  return (board) => isHiddenOn(layout, `${board}/_form`, board);
}
