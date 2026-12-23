// SHARED CONTRACT for the Forum: categories, limits, validation, and the shape of what the public views return. Pure TypeScript.
// Everyone reads (views public_forum_threads / public_forum_comments through the browser); only logged-in members write, through POST /api/forum.
export const FORUM_CATEGORIES = ["question", "discussion", "suggestion", "village", "other"] as const;
export type ForumCategory = (typeof FORUM_CATEGORIES)[number];
export const isForumCategory = (v: unknown): v is ForumCategory => typeof v === "string" && (FORUM_CATEGORIES as readonly string[]).includes(v);
export const CATEGORY_LABEL: Record<ForumCategory, { fa: string; en: string }> = {
  question: { fa: "پرسش", en: "Question" },
  discussion: { fa: "گفت‌وگو", en: "Discussion" },
  suggestion: { fa: "پیشنهاد", en: "Suggestion" },
  village: { fa: "درباره‌ی روستا", en: "About the village" },
  other: { fa: "دیگر", en: "Other" },
};
export const FORUM_LIMITS = { title: 150, body: 50000, comment: 10000, threadsPerDay: 10, /** comments of any status per conversation: keeps every page of the forum within what one request returns */ commentsPerThread: 300 } as const;
export const FORUM_PAGE = 20;

export const FORUM_THREAD_COLUMNS = "id,category,title,body,author_name,pinned,locked,created_at,last_activity_at,up,down,score,comments";
export const FORUM_COMMENT_COLUMNS = "id,thread_id,body,author_name,created_at,up,down";

// Members only: Authorization: Bearer <login token>. Rate limited per IP and per user.
// POST /api/forum   (kind "forum_post")
//   { action: "thread_create", category, title, body }      -> { ok, id }              (at most FORUM_LIMITS.threadsPerDay a day per member: 400 too_many_threads)
//   { action: "comment_create", threadId, body }            -> { ok, id }              (400 thread_locked when an admin locked the thread, 400 thread_full at FORUM_LIMITS.commentsPerThread comments; 404 not_found)
//   { action: "delete", target: "thread"|"comment", id }    -> { ok }                  (your own; it is hidden and an admin can restore it)
// POST /api/forum/vote   (kind "forum_vote")
//   { action: "vote", target: "thread"|"comment", id, value: 1 | -1 | 0 }  -> { ok, up, down, myVote }   (0 clears your vote; a new value replaces the old one)
//   { action: "my_votes", threadIds?: string[], commentIds?: string[] }     -> { ok, votes: { [id]: 1 | -1 } }   (your own votes only; up to 100 ids each)
//   { action: "my_posts", threadId }                                         -> { ok, thread: boolean, comments: string[] }   (which posts of that conversation are mine)
// Reading needs no login at all.
export type ForumError = "bad_fields" | "bad_category" | "forum_title_required" | "forum_body_required" | "too_long";

const clipLine = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim() : "";
const clipText = (v: unknown) =>
  typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : "";

export function parseThreadInput(b: Record<string, unknown>): { ok: true; value: { category: ForumCategory; title: string; body: string } } | { ok: false; error: ForumError } {
  if (!isForumCategory(b.category)) return { ok: false, error: "bad_category" };
  const title = clipLine(b.title);
  if (!title) return { ok: false, error: "forum_title_required" };
  if (title.length > FORUM_LIMITS.title) return { ok: false, error: "too_long" };
  const body = clipText(b.body);
  if (!body) return { ok: false, error: "forum_body_required" };
  if (body.length > FORUM_LIMITS.body) return { ok: false, error: "too_long" };
  return { ok: true, value: { category: b.category, title, body } };
}
export function parseCommentInput(b: Record<string, unknown>): { ok: true; body: string } | { ok: false; error: ForumError } {
  const body = clipText(b.body);
  if (!body) return { ok: false, error: "forum_body_required" };
  if (body.length > FORUM_LIMITS.comment) return { ok: false, error: "too_long" };
  return { ok: true, body };
}

export type ForumThread = {
  id: string; category: ForumCategory; title: string; body: string; authorName: string | null; pinned: boolean; locked: boolean;
  createdAt: string; lastActivityAt: string; up: number; down: number; score: number; comments: number;
};
export type ForumComment = { id: string; threadId: string; body: string; authorName: string | null; createdAt: string; up: number; down: number };
const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
export function threadFromRow(r: Record<string, unknown>): ForumThread {
  return {
    id: String(r.id), category: isForumCategory(r.category) ? r.category : "other", title: s(r.title), body: s(r.body), authorName: typeof r.author_name === "string" && r.author_name ? r.author_name : null,
    pinned: r.pinned === true, locked: r.locked === true, createdAt: s(r.created_at), lastActivityAt: s(r.last_activity_at), up: n(r.up), down: n(r.down), score: n(r.score), comments: n(r.comments),
  };
}
export function commentFromRow(r: Record<string, unknown>): ForumComment {
  return { id: String(r.id), threadId: String(r.thread_id), body: s(r.body), authorName: typeof r.author_name === "string" && r.author_name ? r.author_name : null, createdAt: s(r.created_at), up: n(r.up), down: n(r.down) };
}
/** Language of a user's text (for direction and fonts): Persian when it has Arabic-script letters, else English. */
export const textLang = (t: string): "fa" | "en" => (/[؀-ۿ]/.test(t) ? "fa" : "en");

/** Direction of a longer text that may quote the other script: whichever script has more letters wins. */
export const mainLang = (t: string): "fa" | "en" => {
  const seen = t.replace(/\]\([^\s]*\)/g, "]").replace(/https?:\/\/\S+/g, ""); // addresses are not words the reader sees
  return (seen.match(/[\u0621-\u06ff]/g)?.length ?? 0) > (seen.match(/[A-Za-z]/g)?.length ?? 0) ? "fa" : "en";
};

// Admin side: POST /api/admin/forum (admins only)
//   { action: "list", status?: "open"|"removed"|"all", q?, offset? } -> { ok, threads: AdminForumThread[], total }   (page of 50, newest activity first; includes removed ones)
//   { action: "set_thread", id, fields: { status?, pinned?, locked? } } -> { ok, thread }
//   { action: "delete_thread", id } -> { ok }   (for good, with its comments and votes)
//   { action: "list_comments", threadId } -> { ok, comments: AdminForumComment[] }   (all, removed too)
//   { action: "set_comment", id, status: "ok"|"removed" } -> { ok, comment }
//   { action: "delete_comment", id } -> { ok }
export type AdminForumThread = {
  id: string; category: ForumCategory; title: string; body: string; status: "open" | "removed"; pinned: boolean; locked: boolean;
  createdAt: string; lastActivityAt: string; authorName: string; authorId: string | null; comments: number;
};
export type AdminForumComment = { id: string; threadId: string; body: string; status: "ok" | "removed"; createdAt: string; authorName: string; authorId: string | null };
