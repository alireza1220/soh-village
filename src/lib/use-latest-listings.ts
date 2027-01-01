"use client";
import { useEffect, useState } from "react";
import { readLatestListings, type LatestListings } from "@/lib/public-listings";

export function useLatestListings(initial: LatestListings | null) {
  const [ads, setAds] = useState(initial);
  useEffect(() => {
    let cancelled = false;
    readLatestListings().then((fresh) => {
      if (!cancelled && fresh) setAds(previous => ({ ...previous, ...fresh }));
    });
    return () => { cancelled = true; };
  }, []);
  return ads;
}
