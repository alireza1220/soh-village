import { cache } from "react";
import { notFound } from "next/navigation";
import { PUBLIC_CHAPTER_COLUMNS, PUBLIC_POST_COLUMNS, publicPostFromRow } from "@/lib/posts";
import { fetchPosts } from "@/lib/public-posts";
import { publicRows } from "@/lib/public-rows";
import { UUID } from "@/lib/server-guard";
import { publicSupabase } from "@/lib/supabase";

// Share the home page's four reads for this request only. If the view is
// temporarily unavailable, /news can still retry from the browser.
export async function getNews() {
  const sb = publicSupabase();
  const posts = sb ? await fetchPosts(sb).catch(() => null) : [];
  return { posts, now: Date.now() };
}

// Read the requested post independently of the news feed's newest-100 window.
export const getPost = cache(async (id: string, section: "book" | "news", signal?: AbortSignal) => {
  if (!UUID.test(id)) notFound();
  const columns = section === "book" ? PUBLIC_CHAPTER_COLUMNS : PUBLIC_POST_COLUMNS;
  const [row] = await publicRows(`public_posts?select=${columns}&id=eq.${id.toLowerCase()}&order=id.asc`, { signal });
  if (!row || (row.kind === "book") !== (section === "book")) notFound();
  return publicPostFromRow(row);
});

// Keep the book's complete table of contents, but load only one chapter body.
export async function getContents(signal?: AbortSignal) {
  const rows = await publicRows("public_posts?select=id,title_fa,title_en,chapter_no&kind=eq.book&order=chapter_no.asc,published_at.asc,id.asc", { signal });
  return rows.map(publicPostFromRow);
}
