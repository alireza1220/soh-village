import { PUBLIC_CHAPTER_COLUMNS, PUBLIC_POST_COLUMNS, byPriorityThenNewest, publicPostFromRow, type PublicPost } from "@/lib/posts";
import { keyHeaders, pageReadSignal } from "@/lib/supabase";

type Sb = { url: string; anon: string };
async function getRows(sb: Sb, query: string): Promise<Record<string, unknown>[]> {
  const r = await fetch(`${sb.url}/rest/v1/public_posts?${query}`, {
    headers: keyHeaders(sb.anon), cache: "no-store", signal: pageReadSignal(),
  });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(String(r.status));
  const rows: unknown = await r.json();
  if (!Array.isArray(rows)) throw new Error("Expected public posts");
  return rows;
}

/** Published chapters in reading order. Fails with "400" before migration 020 (no chapter_no column yet). */
export const fetchChapters = (sb: Sb): Promise<PublicPost[]> =>
  getRows(sb, `select=${PUBLIC_CHAPTER_COLUMNS}&kind=eq.book&order=chapter_no.asc,published_at.asc&limit=1000`).then((rows) => rows.map(publicPostFromRow));

/** Chapters for the site search: it needs no chapter number, so this also works before migration 020 (and finds nothing). */
export const fetchChaptersForSearch = (sb: Sb): Promise<PublicPost[]> =>
  getRows(sb, `select=${PUBLIC_POST_COLUMNS}&kind=eq.book&order=published_at.desc&limit=200`).then((rows) => rows.map(publicPostFromRow));

export function fetchPosts(sb: Sb): Promise<PublicPost[]> {
  // Book chapters are not news: they are left out of every list here (the book has its own queries below).
  const get = (query: string) => getRows(sb, `select=${PUBLIC_POST_COLUMNS}&kind=neq.book&${query}`);
  // Extra requests make sure an old urgent/featured post or upcoming event is never pushed out of the newest-100 window.
  // "Upcoming" lasts until 6 hours after the start, as in isUpcoming.
  const since = new Date(Date.now() - 6 * 3600_000).toISOString();
  return Promise.all([
    get("order=published_at.desc,id.asc&limit=100"),
    get("priority=in.(urgent,featured)&order=published_at.desc,id.asc&limit=20"),
    get(`kind=eq.event&event_at=gte.${since}&order=event_at.asc,id.asc&limit=20`),
  ])
    .then((lists) => {
      const seen = new Set<string>();
      return lists.flat().filter((r) => { const id = String(r.id); if (seen.has(id)) return false; seen.add(id); return true; }).map(publicPostFromRow);
    });
}

/** Main news: up to 2 published urgent posts, newest first (home banner). */
export const urgentPosts = (posts: PublicPost[], max = 2) => posts.filter((p) => p.priority === "urgent").sort(byPriorityThenNewest).slice(0, max);
/** Second priority: up to 3 featured posts, newest first (home band). */
export const featuredPosts = (posts: PublicPost[], max = 3) => posts.filter((p) => p.priority === "featured").sort(byPriorityThenNewest).slice(0, max);

/** Newest published news and blog posts together (events excluded), by publish date, newest first. Shown right below the home hero. */
export const latestPosts = (posts: PublicPost[], max = 3) =>
  posts
    .filter((p) => p.kind !== "event")
    .sort((a, b) => Date.parse(b.publishedAt ?? b.createdAt) - Date.parse(a.publishedAt ?? a.createdAt))
    .slice(0, max);
