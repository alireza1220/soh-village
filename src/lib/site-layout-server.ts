// Server only: the saved layout and the admin places, for the first HTML (no flash of hidden content, no jump in order).
// Cached; POST /api/admin/layout and /api/admin/site-places expire the tag, and it refreshes by itself every minute.
import { EMPTY_LAYOUT, LAYOUT_TAG, layoutFromRows, ORDER_COLUMNS, PLACEMENT_COLUMNS, type Layout } from "@/lib/site-layout";
import { readSitePlaces, type SitePlace } from "@/lib/site-places";
import { keyHeaders, pageReadSignal, publicSupabase } from "@/lib/supabase";

export type SiteSnapshot = { layout: Layout; places: SitePlace[] };

/** null = the layout could not be read (not "nothing saved"). */
async function readSnapshot(): Promise<SiteSnapshot | null> {
  const sb = publicSupabase();
  if (!sb) return { layout: EMPTY_LAYOUT, places: [] };
  const next = { tags: [LAYOUT_TAG], revalidate: 60 };
  const signal = pageReadSignal();
  // 404 = that table or view is not there yet: the pages are shown as written in the code. Anything else is a failure.
  const rows = async (query: string): Promise<Record<string, unknown>[]> => {
    const r = await fetch(`${sb.url}/rest/v1/${query}`, { next, headers: keyHeaders(sb.anon), signal });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`${r.status} ${query.split("?")[0]}`);
    const data: unknown = await r.json();
    if (!Array.isArray(data)) throw new Error(`not a list: ${query.split("?")[0]}`);
    return data as Record<string, unknown>[];
  };
  try {
    const [placements, orders, places] = await Promise.all([
      rows(`public_site_placements?select=${PLACEMENT_COLUMNS}&limit=1000`),
      rows(`public_site_orders?select=${ORDER_COLUMNS}&limit=1000`),
      readSitePlaces(async query => {
        const r = await fetch(`${sb.url}/rest/v1/${query}`, {
          next, headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" }, signal,
        });
        return r.status === 404 ? Response.json([]) : r;
      }),
    ]);
    return { layout: layoutFromRows(placements, orders), places };
  } catch {
    return null;
  }
}

/** The last layout this server instance read. */
let lastGood: SiteSnapshot | null = null;

export async function getSiteSnapshot(): Promise<SiteSnapshot> {
  const now = await readSnapshot();
  if (now) lastGood = now;
  // On a cold start the browser can still reload the layout and places.
  return lastGood ?? { layout: EMPTY_LAYOUT, places: [] };
}
