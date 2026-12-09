"use client";
// Photos admins uploaded from the site (public view public_site_photos). Shared by the section pages and the gallery.
// Components that ask at the same moment share one request; `reloadSitePhotos()` (after an upload or removal) makes every user refetch.
import { useEffect, useState } from "react";
import type { Photo } from "@/lib/photos";
import { captionAlt, SITE_PHOTO_COLUMNS, sitePhotoFromRow, sitePhotoUrl, type SitePhoto } from "@/lib/site-photos";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

const EVENT = "soh-site-photos";
let inflight: Promise<SitePhoto[]> | null = null;
function fetchPhotos(sb: { url: string; anon: string }): Promise<SitePhoto[]> {
  if (inflight) return inflight;
  const p = fetch(`${sb.url}/rest/v1/public_site_photos?select=${SITE_PHOTO_COLUMNS}&order=created_at.asc&limit=500`, { headers: keyHeaders(sb.anon), cache: "no-store" })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((rows: unknown) => { if (!Array.isArray(rows)) throw new Error("bad"); return (rows as Record<string, unknown>[]).map(sitePhotoFromRow); })
    .finally(() => { inflight = null; });
  inflight = p;
  return p;
}

/** Tells every component showing site photos to fetch them again. */
export const reloadSitePhotos = () => { try { window.dispatchEvent(new Event(EVENT)); } catch { /* ignore */ } };

/** Uploaded photos, oldest first. [] while loading, on error, and when Supabase is not configured (the static photos still show). */
export function useSitePhotos(): SitePhoto[] {
  const [rows, setRows] = useState<SitePhoto[]>([]);
  useEffect(() => {
    const sb = publicSupabase();
    if (!sb) return;
    let alive = true;
    const run = () => { fetchPhotos(sb).then((r) => { if (alive) setRows(r); }).catch(() => {}); };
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
