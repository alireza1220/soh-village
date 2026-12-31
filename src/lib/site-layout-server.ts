// Server only: the saved layout and the admin places, for the first HTML (no flash of hidden content, no jump in order).
// Cached; POST /api/admin/layout and /api/admin/site-places expire the tag, and it refreshes by itself every minute.
import { cacheLife, cacheTag } from "next/cache";
import { EMPTY_LAYOUT, LAYOUT_TAG, layoutFromRows, ORDER_COLUMNS, PLACEMENT_COLUMNS, type Layout } from "@/lib/site-layout";
import { readSitePlaces, type SitePlace } from "@/lib/site-places";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

export type SiteSnapshot = { layout: Layout; places: SitePlace[] };

/** null = the layout could not be read (not "nothing saved"). */
async function readSnapshot(): Promise<SiteSnapshot | null> {
  "use cache";
  cacheTag(LAYOUT_TAG);
  // expire is long on purpose: an old page is better than one that shows what was hidden.
  const keep = { stale: 300, expire: 31536000 }; // stale under 5 minutes would keep it out of the instant page shell (dev Insight)
  const sb = publicSupabase();
  if (!sb) {
    cacheLife({ ...keep, revalidate: 60 });
    return { layout: EMPTY_LAYOUT, places: [] };
  }
  // 404 = that table or view is not there yet: the pages are shown as written in the code. Anything else is a failure.
  const rows = async (query: string): Promise<Record<string, unknown>[]> => {
    const r = await fetch(`${sb.url}/rest/v1/${query}`, { headers: keyHeaders(sb.anon), signal: AbortSignal.timeout(4000) });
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
          headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" }, signal: AbortSignal.timeout(4000),
        });
        return r.status === 404 ? Response.json([]) : r;
      }),
    ]);
    cacheLife({ ...keep, revalidate: 60 });
    return { layout: layoutFromRows(placements, orders), places };
  } catch {
    cacheLife({ ...keep, revalidate: 5 }); // ask again soon
    return null;
  }
}

/** The last layout this server instance read. */
let lastGood: SiteSnapshot | null = null;

export async function getSiteSnapshot(): Promise<SiteSnapshot> {
  const now = await readSnapshot();
  if (now) return (lastGood = now);
  if (lastGood) return lastGood;
  // A build must not fail because Supabase is down: the pages as written, re-read within seconds of going live.
  if (process.env.NEXT_PHASE === "phase-production-build") return { layout: EMPTY_LAYOUT, places: [] };
  // While running, a failed re-render leaves the last generated page in place.
  throw new Error("The saved page layout could not be read.");
}
