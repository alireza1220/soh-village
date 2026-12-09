"use client";
// Browser helpers for the Forum. Reading: the public views with the anon key (no login). Writing: POST /api/forum with the member's token.
import { postJson } from "@/components/listing-api";
import { authToken } from "@/lib/auth";
import { commentFromRow, FORUM_COMMENT_COLUMNS, FORUM_PAGE, FORUM_THREAD_COLUMNS, threadFromRow, type ForumCategory, type ForumComment, type ForumThread } from "@/lib/forum";
import { keyHeaders, publicSupabase } from "@/lib/supabase";

export type ForumSort = "latest" | "top";
const ORDER: Record<ForumSort, string> = {
  latest: "pinned.desc,last_activity_at.desc",
  top: "score.desc,last_activity_at.desc",
};

async function read(path: string): Promise<Record<string, unknown>[] | null> {
  const sb = publicSupabase();
  if (!sb) return null;
  try {
    const r = await fetch(`${sb.url}/rest/v1/${path}`, { headers: keyHeaders(sb.anon), cache: "no-store" });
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
  const rows = await read(`public_forum_threads?select=${FORUM_THREAD_COLUMNS}${cat}&order=${ORDER[o.sort]}&limit=${FORUM_PAGE + 1}&offset=${o.offset}`);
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
  const rows = await read(`public_forum_comments?select=${FORUM_COMMENT_COLUMNS}&thread_id=eq.${encodeURIComponent(threadId)}&order=created_at.asc&limit=500`);
  return rows ? rows.map(commentFromRow) : null;
}

type Reply = { ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string };
async function member(path: string, body: Record<string, unknown>): Promise<Reply> {
  const token = await authToken();
  if (!token) return { ok: false, status: 401, error: "unauthorized" };
  const r = await postJson(path, body, token);
  if (r.ok) return { ok: true, data: r.data };
  return { ok: false, status: r.status, error: typeof r.data.error === "string" ? r.data.error : "store_failed" };
}
export const forumPost = (body: Record<string, unknown>) => member("/api/forum", body);
export const forumVote = (body: Record<string, unknown>) => member("/api/forum/vote", body);
export async function myVotes(threadIds: string[], commentIds: string[]): Promise<Record<string, number>> {
  if (threadIds.length === 0 && commentIds.length === 0) return {};
  const r = await forumVote({ action: "my_votes", threadIds, commentIds });
  return r.ok && r.data.votes && typeof r.data.votes === "object" ? (r.data.votes as Record<string, number>) : {};
}
export async function myPosts(threadId: string): Promise<{ thread: boolean; comments: string[] }> {
  const r = await forumVote({ action: "my_posts", threadId });
  return r.ok ? { thread: r.data.thread === true, comments: Array.isArray(r.data.comments) ? (r.data.comments as string[]) : [] } : { thread: false, comments: [] };
}
