"use client";
import { useCallback, useEffect, useState } from "react";
import type { BoardId } from "@/lib/boards";
import type { Listing } from "@/lib/market";
import { readBoard } from "@/lib/public-listings";

export type LiveStatus = "loading" | "ready" | "error";

/** The posting form sends this window event once an ad, or its photos, are saved: the board then reads again. */
export const LISTING_POSTED = "soh:listing-posted";

/** Start with the server result, refresh on mount and keep the retry button working. */
export function useLiveListings(board: BoardId, initial: Listing[] | null) {
  const [listings, setListings] = useState(initial ?? []);
  const [status, setStatus] = useState<LiveStatus | "refreshing">(initial ? "refreshing" : "loading");
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => { setStatus(listings.length ? "refreshing" : "loading"); setAttempt((n) => n + 1); }, [listings.length]);

  useEffect(() => {
    let cancelled = false;
    readBoard(board).then(({ listings }) => {
      if (cancelled) return;
      if (listings) setListings(listings);
      setStatus(listings ? "ready" : "error");
    });
    return () => { cancelled = true; };
  }, [attempt, board]);
  useEffect(() => {
    window.addEventListener(LISTING_POSTED, reload);
    return () => window.removeEventListener(LISTING_POSTED, reload);
  }, [reload]);

  return { listings, status, reload };
}
