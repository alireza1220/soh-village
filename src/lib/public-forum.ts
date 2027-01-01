import { commentFromRow, FORUM_COMMENT_COLUMNS, FORUM_PAGE, FORUM_THREAD_COLUMNS, threadFromRow, type ForumCategory, type ForumComment, type ForumThread } from "@/lib/forum";
import { keyHeaders, pageReadSignal, publicSupabase } from "@/lib/supabase";

export type ForumSort = "latest" | "top";
const ORDER: Record<ForumSort, string> = {
  latest: "pinned.desc,last_activity_at.desc,id.asc",
  top: "score.desc,last_activity_at.desc,id.asc",
};

async function read(path: string, signal = AbortSignal.timeout(8000)): Promise<Record<string, unknown>[] | null> {
  const sb = publicSupabase();
  if (!sb) return null;
  try {
    const r = await fetch(`${sb.url}/rest/v1/${path}`, { headers: keyHeaders(sb.anon), cache: "no-store", signal });
    if (r.status === 404) return []; // Optional forum views have not been installed.
    if (!r.ok) return null;
    const rows: unknown = await r.json();
    return Array.isArray(rows) ? (rows as Record<string, unknown>[]) : null;
  } catch {
    return null;
  }
}

/** One page of threads (FORUM_PAGE) and whether there is more. null = could not load. */
export async function fetchThreads(o: { category: ForumCategory | "all"; sort: ForumSort; offset: number }): Promise<{ items: ForumThread[]; more: boolean } | null> {
  const cat = o.category === "all" ? "" : `&category=eq.${o.category}`;
  const rows = await read(`public_forum_threads?select=${FORUM_THREAD_COLUMNS}${cat}&order=${ORDER[o.sort]}&limit=${FORUM_PAGE + 1}&offset=${o.offset}`, pageReadSignal());
  if (!rows) return null;
  return { items: rows.slice(0, FORUM_PAGE).map(threadFromRow), more: rows.length > FORUM_PAGE };
}
/** One thread by id; undefined when it does not exist (or is hidden); null = could not load. */
export async function fetchThread(id: string): Promise<ForumThread | undefined | null> {
  const rows = await read(`public_forum_threads?select=${FORUM_THREAD_COLUMNS}&id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rows) return null;
  return rows[0] ? threadFromRow(rows[0]) : undefined;
}
export async function fetchComments(threadId: string): Promise<ForumComment[] | null> {
  const rows = await read(`public_forum_comments?select=${FORUM_COMMENT_COLUMNS}&thread_id=eq.${encodeURIComponent(threadId)}&order=created_at.asc,id.asc&limit=500`);
  return rows ? rows.map(commentFromRow) : null;
}
