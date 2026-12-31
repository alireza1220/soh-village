"use client";
// Places (cards) admins added to sections (public view public_site_places). Same sharing rules as use-site-photos.
import { useEffect, useState } from "react";
import { SITE_PLACE_COLUMNS, sitePlaceFromRow, type SitePlace } from "@/lib/site-places";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

const EVENT = "soh-site-places";
const NONE: SitePlace[] = [];
let inflight: Promise<SitePlace[]> | null = null;
function fetchPlaces(sb: { url: string; anon: string }): Promise<SitePlace[]> {
  if (inflight) return inflight;
  const p = fetch(`${sb.url}/rest/v1/public_site_places?select=${SITE_PLACE_COLUMNS}&order=created_at.asc&limit=1000`, { headers: keyHeaders(sb.anon), cache: "no-store" })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((rows: unknown) => { if (!Array.isArray(rows)) throw new Error("bad"); return (rows as Record<string, unknown>[]).map(sitePlaceFromRow); })
    .finally(() => { inflight = null; });
  inflight = p;
  return p;
}

/** Tells every component showing places to fetch them again (after an admin added, changed or removed one). */
export const reloadSitePlaces = () => { inflight = null; try { window.dispatchEvent(new Event(EVENT)); } catch { /* ignore */ } };

/** Places added by admins, oldest first. Until loaded (and on error): `initial`, the server's snapshot. */
export function useSitePlaces(initial: SitePlace[] = NONE, enabled = true): SitePlace[] {
  const [rows, setRows] = useState<SitePlace[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const sb = publicSupabase();
    if (!sb) return;
    let alive = true;
    const run = () => { fetchPlaces(sb).then((r) => { if (alive) setRows(r); }).catch(() => {}); };
    run();
    window.addEventListener(EVENT, run);
    return () => { alive = false; window.removeEventListener(EVENT, run); };
  }, [enabled]);
  return rows ?? initial;
}
