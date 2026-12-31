"use client";
// Places (cards) admins added to sections (public view public_site_places). Same sharing rules as use-site-photos.
import { useEffect, useState } from "react";
import { readSitePlaces, type SitePlace } from "@/lib/site-places";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

const EVENT = "soh-site-places";
const NONE: SitePlace[] = [];
let inflight: Promise<SitePlace[]> | null = null;
function fetchPlaces(sb: { url: string; anon: string }): Promise<SitePlace[]> {
  if (inflight) return inflight;
  const p = readSitePlaces(query => fetch(`${sb.url}/rest/v1/${query}`, {
    headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" }, cache: "no-store",
  })).finally(() => { if (inflight === p) inflight = null; });
  inflight = p;
  return p;
}

/** Tells every component showing places to fetch them again (after an admin added, changed or removed one). */
export function reloadSitePlaces(saved?: SitePlace | string) {
  inflight = null;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: saved }));
}

/** Places added by admins, oldest first. Until loaded (and on error): `initial`, the server's snapshot. */
export function useSitePlaces(initial: SitePlace[] = NONE, enabled = true): SitePlace[] {
  const [rows, setRows] = useState<SitePlace[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const sb = publicSupabase();
    if (!sb) return;
    let revision = 0;
    const run = (event?: Event) => {
      const request = ++revision;
      const saved = (event as CustomEvent<SitePlace | string> | undefined)?.detail;
      // Apply the canonical save (or deleted id) even if the follow-up read fails.
      if (saved) setRows(previous => {
        const rows = previous ?? initial;
        if (typeof saved === "string") return rows.filter(p => p.id !== saved);
        return rows.some(p => p.id === saved.id) ? rows.map(p => p.id === saved.id ? saved : p) : [...rows, saved];
      });
      fetchPlaces(sb).then(r => { if (request === revision) setRows(r); }).catch(() => {});
    };
    run();
    window.addEventListener(EVENT, run);
    return () => { revision++; window.removeEventListener(EVENT, run); };
  }, [enabled, initial]);
  return rows ?? initial;
}
