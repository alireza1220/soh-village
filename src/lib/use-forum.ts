"use client";
// Browser helpers for the Forum. Reading: the public views with the anon key (no login). Writing: POST /api/forum with the member's token.
import { postJson } from "@/components/listing-api";
import { authToken } from "@/lib/auth";
export { fetchThreads, fetchThread, fetchComments, type ForumSort } from "@/lib/public-forum";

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
