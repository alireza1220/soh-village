"use client";
import { useCallback, useEffect, useState } from "react";
import type { PublicPost } from "@/lib/posts";
import { fetchPosts } from "@/lib/public-posts";
import type { LiveStatus } from "@/lib/use-live-listings";
import { publicSupabase } from "@/lib/supabase";

export { fetchChapters, fetchChaptersForSearch, fetchPosts } from "@/lib/public-posts";

/** A Back navigation can reuse old server data. Refresh on every mount, keeping
 * the current posts visible until a successful response (including an empty one). */
export function useLivePosts(initial: PublicPost[] | null) {
  const [fresh, setFresh] = useState<{ posts: PublicPost[]; now: number } | null>(null);
  const [status, setStatus] = useState<LiveStatus>(initial ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => { setStatus("loading"); setAttempt((n) => n + 1); }, []);

  useEffect(() => {
    const sb = publicSupabase();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- env is only known in the browser
    if (!sb) { setStatus("ready"); return; }
    let cancelled = false;
    fetchPosts(sb)
      .then((rows) => {
        if (cancelled) return;
        setFresh({ posts: rows, now: Date.now() });
        setStatus("ready");
      })
      .catch(() => { if (!cancelled) setStatus(initial ? "ready" : "error"); });
    return () => { cancelled = true; };
  }, [initial, attempt]);

  return { posts: fresh?.posts ?? initial ?? [], refreshedAt: fresh?.now, status, reload };
}
