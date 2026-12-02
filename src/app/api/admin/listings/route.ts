import { adminGate, adminListing, DAY, likeValue, offsetOf, PAGE_SIZE, patchListing, postersFor, queryOf, totalOf } from "@/lib/admin-server";
import { isListingStatus } from "@/lib/admin-types";
import { isBoard } from "@/lib/boards";
import { findRow, purgeImages, savePhotoList, signListingPhotos } from "@/lib/listing-actions";
import { parseListingInput } from "@/lib/listing-validation";
import { failure, json, sbHeaders, UUID, type Row, type Sb } from "@/lib/server-guard";

// POST /api/admin/listings  (admins only; see src/lib/admin-types.ts)
//   list: status (default "approved", or "all"; "archived" and the others work too), board, q (title / details), offset; 50 per page, newest first.
//   set_status: approve / reject / remove / put back to pending. update: fix the text fields, and fields.images (the ordered photo names) adds or removes photos; image_sign hands out signed upload urls for new photos.
export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, body: b } = ctx;
  try {
    if (b.action === "list") return await list(ctx);
    if (b.action !== "set_status" && b.action !== "update" && b.action !== "image_sign") return json({ error: "bad_action" }, 400);

    const id = typeof b.id === "string" ? b.id : "";
    if (!UUID.test(id)) return json({ error: "not_found" }, 404);
    if (b.action === "set_status" && !isListingStatus(b.status)) return json({ error: "bad_status" }, 400);
    const row = await findRow(sb, `id=eq.${id}`);
    if (row === "error") return failure("admin_listing_find");
    if (!row) return json({ error: "not_found" }, 404);

    const posters = await postersFor(sb, [row.owner_id]);
    if (posters instanceof Response) return posters;
    // Photos: a signed upload for new ones (any ad that still exists), then "update" with the new ordered fields.images.
    if (b.action === "image_sign") {
      if (row.status === "removed") return json({ error: "not_editable" }, 409);
      return signListingPhotos(sb, row, b.items);
    }
    const answer = (r: Row) => json({ ok: true, listing: adminListing(r, posters) });

    if (b.action === "set_status") {
      const status = b.status as string;
      if (row.status === status) {
        if (status === "removed") await purgeImages(sb, row); // a retry of a remove that left photos behind
        return answer(row);
      }
      if (status === "archived" && (row.status === "rejected" || row.status === "removed")) return json({ error: "conflict" }, 409);
      const patch: Row = { status };
      if (status === "approved") {
        // Like the DB trigger: only the FIRST approval starts the clock; a re-approval after an edit must not renew the ad.
        const now = Date.now();
        if (typeof row.approved_at !== "string") {
          patch.approved_at = new Date(now).toISOString();
          patch.expires_at = new Date(now + 30 * DAY).toISOString();
        } else {
          const old = typeof row.expires_at === "string" ? Date.parse(row.expires_at) : NaN;
          if (Number.isNaN(old) || old <= now) patch.expires_at = new Date(now + 30 * DAY).toISOString(); // an expired ad does not stay dead
        }
      }
      const out = await patchListing(sb, row, patch);
      if (out === "error") return failure("admin_listing_status");
      if (!out) return json({ error: "conflict" }, 409);
      if (status === "removed") await purgeImages(sb, row); // best effort; the nightly sweep retries
      return answer(status === "removed" ? { ...out, images: [] } : out);
    }

    // update: the admin fixes text fields and may replace the ordered photo list. Contact fields are ignored (the phone always comes from the poster's profile).
    if (!b.fields || typeof b.fields !== "object" || Array.isArray(b.fields)) return json({ error: "bad_fields" }, 400);
    const fields = { ...(b.fields as Record<string, unknown>) };
    const newImages = fields.images;
    delete fields.images;
    if (newImages !== undefined && row.status === "removed") return json({ error: "not_editable" }, 409);
    const parsed = parseListingInput(fields, "update", {
      board: isBoard(row.board) ? row.board : "market",
      currentType: String(row.type ?? ""),
      currentCategory: String(row.category ?? ""),
    });
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    if (Object.keys(parsed.value).length === 0 && newImages === undefined) return answer(row);
    let out: Row | null | "error" = row;
    if (Object.keys(parsed.value).length > 0) out = await patchListing(sb, row, { ...parsed.value });
    if (out === "error") return failure("admin_listing_update");
    if (!out) return json({ error: "conflict" }, 409);
    if (newImages !== undefined) {
      const cur: Row = out;
      const saved = await savePhotoList(sb, cur, newImages, (patch) => patchListing(sb, cur, patch));
      if (saved instanceof Response) return saved;
      if (!saved) return json({ error: "conflict" }, 409);
      out = saved;
    }
    return answer(out);
  } catch (e) {
    return failure("admin_listings_exception", undefined, e);
  }
}

async function list({ sb, body: b }: { sb: Sb; body: Record<string, unknown> }): Promise<Response> {
  const status = b.status === undefined ? "approved" : b.status; // ads go live at once; admins moderate after the fact
  if (status !== "all" && !isListingStatus(status)) return json({ error: "bad_status" }, 400);
  if (b.board !== undefined && b.board !== null && b.board !== "all" && !isBoard(b.board)) return json({ error: "bad_board" }, 400);
  let filter = "";
  if (status !== "all") filter += `&status=eq.${status}`;
  if (isBoard(b.board)) filter += `&board=eq.${b.board}`;
  const q = queryOf(b.q);
  if (q) filter += `&or=${encodeURIComponent(`(title.ilike.${likeValue(q)},details.ilike.${likeValue(q)})`)}`;
  const res = await fetch(
    `${sb.url}/rest/v1/listings?select=*${filter}&order=created_at.desc&limit=${PAGE_SIZE}&offset=${offsetOf(b.offset)}`,
    { headers: { ...sbHeaders(sb), Prefer: "count=exact" }, cache: "no-store" },
  );
  if (!res.ok) return failure("admin_listings_list", res);
  const total = totalOf(res);
  const rows = (await res.json()) as Row[];
  const posters = await postersFor(sb, rows.map((r) => r.owner_id));
  if (posters instanceof Response) return posters;
  return json({ ok: true, listings: rows.map((r) => adminListing(r, posters)), total });
}
