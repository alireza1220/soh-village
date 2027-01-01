"use client";
// What the map shows from the database: admins' changes (public view, anon key) and the member's own places (API, login token).
import { useCallback, useEffect, useState } from "react";
import { postJson } from "@/components/listing-api";
import { authToken } from "@/lib/auth";
import { featureFromRow, MAP_LIMITS, type MapFeature } from "@/lib/map-features";
import type { MyPlace } from "@/lib/my-places";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

const CHUNK = 1000;

/** The admins' changes from the public view, or null when it cannot be read. */
export async function fetchFeatures(): Promise<MapFeature[] | null> {
  const sb = publicSupabase();
  if (!sb) return null;
  const out: MapFeature[] = [];
  try {
    while (out.length < MAP_LIMITS.features) {
      const r = await fetch(`${sb.url}/rest/v1/public_map_features?select=*&order=id&limit=${CHUNK}&offset=${out.length}`, {
        headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" }, cache: "no-store",
      });
      if (!r.ok) return null; // e.g. migration 019 not run yet: the shipped places stay
      const rows: unknown = await r.json();
      if (!Array.isArray(rows)) return null;
      out.push(...(rows as Record<string, unknown>[]).map(featureFromRow));
      // PostgREST can cap the batch below CHUNK. A partial refresh would drop features from the initial map.
      const total = Number(r.headers.get("content-range")?.split("/")[1]);
      if (!rows.length || (Number.isFinite(total) ? out.length >= total : rows.length < CHUNK)) break;
    }
  } catch {
    return null;
  }
  return out;
}

/** `settled`: the read has finished (well or not), so a deep link can be answered with the right position. */
export function useFeatures(initial: MapFeature[]) {
  const [features, setFeatures] = useState<MapFeature[]>(initial);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let alive = true;
    void fetchFeatures().then((f) => {
      if (!alive) return;
      if (f) setFeatures(f);
      setSettled(true);
    });
    return () => { alive = false; };
  }, []);
  return { features, setFeatures, settled };
}

export type ApiReply = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };
export async function myPost(body: Record<string, unknown>): Promise<ApiReply> {
  const token = await authToken();
  if (!token) return { ok: false, error: "unauthorized" };
  const r = await postJson("/api/my/places", body, token);
  if (r.ok) return { ok: true, data: r.data };
  return { ok: false, error: typeof r.data.error === "string" ? r.data.error : "store_failed" };
}

type Mine = { uid: string; places: MyPlace[]; error: string };
const NO_PLACES: MyPlace[] = [];

/** The logged-in member's places. Kept with the user id, so another account never sees them. */
export function useMyPlaces(uid: string | null) {
  const [state, setState] = useState<Mine | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void myPost({ action: "list" }).then((r) => {
      if (!alive) return;
      if (r.ok && Array.isArray(r.data.places)) setState({ uid, places: r.data.places as MyPlace[], error: "" });
      else setState({ uid, places: [], error: r.ok ? "store_failed" : r.error });
    });
    return () => { alive = false; };
  }, [uid, round]);
  const mine = state && state.uid === uid ? state : null;
  const change = useCallback((fn: (p: MyPlace[]) => MyPlace[]) => setState((s) => (s ? { ...s, places: fn(s.places) } : s)), []);
  const reload = useCallback(() => { setState(null); setRound((n) => n + 1); }, []);
  return { places: mine?.places ?? NO_PLACES, loaded: !!mine, error: mine?.error ?? "", change, reload };
}
