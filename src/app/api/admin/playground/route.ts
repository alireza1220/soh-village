import { adminGate } from "@/lib/admin-server";
import { IMAGE_EXTS, IMAGE_NAME_RE, type ImageExt } from "@/lib/listing-images";
import { commentFromRow, pageFromRow, parseComment, parsePageInput, PLAYGROUND_IMAGE_BUCKET, PLAYGROUND_IMAGE_MAX, playgroundImagePath, type PlaygroundImage } from "@/lib/playground";
import { newCoverName } from "@/lib/post-images";
import { failure, json, sbHeaders, UUID, type Row, type Sb } from "@/lib/server-guard";
import { listObjects, removeObjects, signRead, signUpload } from "@/lib/storage";

// POST /api/admin/playground  (admins only; see src/lib/playground.ts)  draft pages for review, their images and their comments.
// Nothing here is ever public: the tables are server-only and the image bucket is private (admins get short-lived signed addresses).
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });

/** "First Family" of an admin, or "API" for a call made with the static key. */
async function nameOf(sb: Sb, userId: string): Promise<string> {
  if (!userId) return "API";
  try {
    const res = await fetch(`${sb.url}/rest/v1/profiles?select=first_name,family_name&user_id=eq.${userId}&limit=1`, { headers: sbHeaders(sb), cache: "no-store" });
    if (!res.ok) return "Admin";
    const r = ((await res.json()) as Row[])[0];
    const n = `${String(r?.first_name ?? "")} ${String(r?.family_name ?? "")}`.trim();
    return (n || "Admin").slice(0, 80);
  } catch {
    return "Admin";
  }
}

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, user, body: b } = ctx;
  const pages = `${sb.url}/rest/v1/playground_pages`;
  const comments = `${sb.url}/rest/v1/playground_comments`;
  const headers = sbHeaders(sb);
  try {
    if (b.action === "list") {
      const [pr, cr] = await Promise.all([
        fetch(`${pages}?select=id,title,lang,author_name,created_at,updated_at&order=updated_at.desc&limit=200`, { headers, cache: "no-store" }),
        fetch(`${comments}?select=page_id,resolved&limit=5000`, { headers, cache: "no-store" }),
      ]);
      if (!pr.ok) return failure("playground_list", pr);
      if (!cr.ok) return failure("playground_list_comments", cr);
      const count = new Map<string, { all: number; open: number }>();
      for (const c of (await cr.json()) as Row[]) {
        const k = String(c.page_id);
        const cur = count.get(k) ?? { all: 0, open: 0 };
        cur.all++;
        if (c.resolved !== true) cur.open++;
        count.set(k, cur);
      }
      const out = ((await pr.json()) as Row[]).map((r) => {
        const pg = pageFromRow(r); // the select has no body column, so it is ""; the list never carries texts
        const n = count.get(pg.id) ?? { all: 0, open: 0 };
        return { id: pg.id, title: pg.title, lang: pg.lang, authorName: pg.authorName, createdAt: pg.createdAt, updatedAt: pg.updatedAt, comments: n.all, open: n.open };
      });
      return json({ ok: true, pages: out });
    }

    if (b.action === "create") {
      const parsed = parsePageInput(b.fields, "create");
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const row = { ...parsed.value, author_id: user.id || null, author_name: await nameOf(sb, user.id) };
      const res = await fetch(pages, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify(row), cache: "no-store" });
      if (!res.ok) return failure("playground_create", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return failure("playground_create_empty");
      return json({ ok: true, page: pageFromRow(r) });
    }

    if (b.action === "comment_resolve" || b.action === "comment_delete") {
      const cid = typeof b.commentId === "string" ? b.commentId : "";
      if (!UUID.test(cid)) return json({ error: "not_found" }, 404);
      if (b.action === "comment_delete") {
        const res = await fetch(`${comments}?id=eq.${cid}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
        if (!res.ok) return failure("playground_comment_delete", res);
        if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
        return json({ ok: true });
      }
      if (typeof b.resolved !== "boolean") return json({ error: "bad_fields" }, 400);
      const res = await fetch(`${comments}?id=eq.${cid}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify({ resolved: b.resolved }), cache: "no-store" });
      if (!res.ok) return failure("playground_comment_resolve", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return json({ error: "not_found" }, 404);
      return json({ ok: true, comment: commentFromRow(r) });
    }

    // Every action below names a page.
    if (!["get", "update", "delete", "image_sign", "comment_add"].includes(String(b.action))) return json({ error: "bad_action" }, 400);
    const id = typeof b.id === "string" ? b.id : "";
    if (!UUID.test(id)) return json({ error: "not_found" }, 404);
    const find = await fetch(`${pages}?select=*&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
    if (!find.ok) return failure("playground_find", find);
    const current = ((await find.json()) as Row[])[0];
    if (!current) return json({ error: "not_found" }, 404);

    if (b.action === "get") {
      const [cr, stored] = await Promise.all([
        fetch(`${comments}?select=*&page_id=eq.${id}&order=created_at.asc&limit=500`, { headers, cache: "no-store" }),
        listObjects(sb, id, PLAYGROUND_IMAGE_BUCKET),
      ]);
      if (!cr.ok) return failure("playground_get_comments", cr);
      const names = (stored ?? []).map((o) => o.name).filter((n) => IMAGE_NAME_RE.test(n)).slice(0, PLAYGROUND_IMAGE_MAX);
      const signed = await Promise.all(names.map(async (name) => ({ name, url: await signRead(sb, playgroundImagePath(id, name), PLAYGROUND_IMAGE_BUCKET) })));
      const images: PlaygroundImage[] = signed.filter((x): x is PlaygroundImage => !!x.url);
      return json({ ok: true, page: pageFromRow(current), comments: ((await cr.json()) as Row[]).map(commentFromRow), images });
    }

    if (b.action === "update") {
      const parsed = parsePageInput(b.fields, "update");
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      if (Object.keys(parsed.value).length === 0) return json({ ok: true, page: pageFromRow(current) });
      const res = await fetch(`${pages}?id=eq.${id}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify(parsed.value), cache: "no-store" });
      if (!res.ok) return failure("playground_update", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return json({ error: "not_found" }, 404);
      return json({ ok: true, page: pageFromRow(r) });
    }

    if (b.action === "delete") {
      const res = await fetch(`${pages}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
      if (!res.ok) return failure("playground_delete", res);
      const list = await listObjects(sb, id, PLAYGROUND_IMAGE_BUCKET); // best effort: a leftover object is private and harmless
      if (list?.length) await removeObjects(sb, list.map((o) => playgroundImagePath(id, o.name)), PLAYGROUND_IMAGE_BUCKET);
      return json({ ok: true });
    }

    if (b.action === "image_sign") {
      if (typeof b.ext !== "string" || !(IMAGE_EXTS as readonly string[]).includes(b.ext)) return json({ error: "bad_fields" }, 400);
      const present = await listObjects(sb, id, PLAYGROUND_IMAGE_BUCKET);
      if (!present) return json({ error: "upload_failed" }, 502);
      if (present.length >= PLAYGROUND_IMAGE_MAX) return json({ error: "too_many_page_images" }, 400);
      const name = newCoverName(b.ext as ImageExt);
      const url = await signUpload(sb, playgroundImagePath(id, name), PLAYGROUND_IMAGE_BUCKET);
      if (!url) return json({ error: "upload_failed" }, 502);
      return json({ ok: true, name, upload: { url, method: "PUT" } });
    }

    if (b.action === "comment_add") {
      const parsed = parseComment(b.body, b.quote);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const row = { page_id: id, author_id: user.id || null, author_name: await nameOf(sb, user.id), quote: parsed.quote, body: parsed.body };
      const res = await fetch(comments, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify(row), cache: "no-store" });
      if (!res.ok) return failure("playground_comment_add", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return failure("playground_comment_empty");
      return json({ ok: true, comment: commentFromRow(r) });
    }

    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("playground_exception", undefined, e);
  }
}
