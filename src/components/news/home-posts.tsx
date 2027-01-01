"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useLivePosts } from "@/lib/use-live-posts";
import { homePosts } from "./news-common";

type Feed = ReturnType<typeof homePosts>;
const HomePosts = createContext<Feed | null>(null);

/** The four independently placed blocks share one browser refresh. */
export function HomePostsProvider({ initial, children }: { initial: Feed; children: ReactNode }) {
  const { posts, refreshedAt } = useLivePosts(null);
  const feed = refreshedAt === undefined ? initial : homePosts(posts, refreshedAt);
  return <HomePosts.Provider value={feed}>{children}</HomePosts.Provider>;
}

export const useHomePosts = () => useContext(HomePosts)!;
