import { adminGate, countRows } from "@/lib/admin-server";
import { LISTING_STATUSES, type AdminCounts } from "@/lib/admin-types";
import type { PostKind } from "@/lib/posts";
import { failure, json } from "@/lib/server-guard";

// Book chapters are not news: they have no card here (their drafts do count among the drafts).
const COUNTED: PostKind[] = ["news", "blog", "event"];

// POST /api/admin/overview  body {}  ->  { ok: true, counts: AdminCounts }. Admins only. Counts only; one cheap request each.
export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb } = ctx;
  try {
    const jobs = [
      ...LISTING_STATUSES.map((s) => countRows(sb, "listings", `status=eq.${s}`)),
      countRows(sb, "profiles"),
      countRows(sb, "profiles", "role=eq.admin"),
      ...COUNTED.map((k) => countRows(sb, "posts", `kind=eq.${k}`)),
      countRows(sb, "posts", "published=eq.false"),
      ...(["new", "read", "done"] as const).map((st) => countRows(sb, "contact_requests", `status=eq.${st}`)),
    ];
    const out = await Promise.all(jobs);
    const bad = out.find((x): x is Response => x instanceof Response);
    if (bad) return bad;
    const n = out as number[];
    const counts: AdminCounts = {
      listings: Object.fromEntries(LISTING_STATUSES.map((s, i) => [s, n[i]])) as AdminCounts["listings"],
      users: n[LISTING_STATUSES.length],
      admins: n[LISTING_STATUSES.length + 1],
      posts: { news: n[LISTING_STATUSES.length + 2], blog: n[LISTING_STATUSES.length + 3], event: n[LISTING_STATUSES.length + 4], drafts: n[LISTING_STATUSES.length + 5] },
      requests: { new: n[LISTING_STATUSES.length + 6], read: n[LISTING_STATUSES.length + 7], done: n[LISTING_STATUSES.length + 8] },
    };
    return json({ ok: true, counts });
  } catch (e) {
    return failure("admin_overview_exception", undefined, e);
  }
}
