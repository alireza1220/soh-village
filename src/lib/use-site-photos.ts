"use client";
// Photos admins uploaded from the site (public view public_site_photos). Shared by the section pages and the gallery.
// Components that ask at the same moment share one request; `reloadSitePhotos()` (after an upload or removal) makes every user refetch.
import { useEffect, useState } from "react";
import type { Photo } from "@/lib/photos";
import { captionAlt, SITE_PHOTO_COLUMNS, SITE_PHOTO_COLUMNS_BEFORE_PLACEMENTS, sitePhotoFromRow, sitePhotoUrl, type SitePhoto } from "@/lib/site-photos";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

const EVENT = "soh-site-photos";
const PAGE = 1000;
/** All rows, a page at a time (the database answers with at most PAGE rows per request). */
async function fetchAllRows(sb: { url: string; anon: string }): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  let columns = SITE_PHOTO_COLUMNS;
  const get = (offset: number) => fetch(`${sb.url}/rest/v1/public_site_photos?select=${columns}&order=created_at.asc,id.asc&limit=${PAGE}&offset=${offset}`, { headers: keyHeaders(sb.anon), cache: "no-store" });
  for (let offset = 0; offset < 20 * PAGE; offset += PAGE) {
    let r = await get(offset);
    // 400 = a column is missing: migration 021 has not been run yet
    if (r.status === 400 && columns === SITE_PHOTO_COLUMNS) { columns = SITE_PHOTO_COLUMNS_BEFORE_PLACEMENTS; r = await get(offset); }
    if (!r.ok) throw new Error(String(r.status));
    const rows: unknown = await r.json();
    if (!Array.isArray(rows)) throw new Error("bad");
    all.push(...(rows as Record<string, unknown>[]));
    if (rows.length < PAGE) break;
  }
  return all;
}
let inflight: Promise<SitePhoto[]> | null = null;
function fetchPhotos(sb: { url: string; anon: string }): Promise<SitePhoto[]> {
  if (inflight) return inflight;
  const p = fetchAllRows(sb)
    .then((rows) => rows.map(sitePhotoFromRow))
    .finally(() => { inflight = null; });
  inflight = p;
  return p;
}

/** Tells every component showing site photos to fetch them again. */
export const reloadSitePhotos = () => { try { window.dispatchEvent(new Event(EVENT)); } catch { /* ignore */ } };

const NONE: SitePhoto[] = [];
/** Uploaded photos, oldest first. [] while loading, on error, and when Supabase is not configured (the static photos still show). */
export function useSitePhotos(): SitePhoto[] {
  return useLoadedSitePhotos() ?? NONE;
}

/** The same, but null while the first answer is still on the way (an error or no Supabase answers []). */
export function useLoadedSitePhotos(): SitePhoto[] | null {
  const [rows, setRows] = useState<SitePhoto[] | null>(null);
  useEffect(() => {
    const sb = publicSupabase();
    if (!sb) { queueMicrotask(() => setRows(NONE)); return; }
    let alive = true;
    const run = () => { fetchPhotos(sb).then((r) => { if (alive) setRows(r); }).catch(() => { if (alive) setRows((old) => old ?? NONE); }); };
    run();
    window.addEventListener(EVENT, run);
    return () => { alive = false; window.removeEventListener(EVENT, run); };
  }, []);
  return rows;
}

/** A site photo in the shape the static photos have, with `url` set so it is shown from storage. */
export function sitePhotoAsPhoto(p: SitePhoto): Photo | null {
  const sb = publicSupabase();
  if (!sb) return null;
  const cap = { fa: p.captionFa ?? p.captionEn ?? "", en: p.captionEn ?? p.captionFa ?? "" };
  return {
    file: p.file, url: sitePhotoUrl(sb.url, p.section, p.file), width: p.width, height: p.height, section: p.section, scope: "soh",
    alt: { fa: captionAlt(cap.fa) || "عکس", en: captionAlt(cap.en) || "Photo" }, caption: cap, credit: p.credit, license: p.license,
  };
}
