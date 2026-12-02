import { findRow, signListingPhotos } from "@/lib/listing-actions";
import { authenticate, json, readBody, requireProfile, UUID } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

// Step 2 of the photo upload: hands out signed upload URLs (one for the full photo, one for the thumbnail) for a listing the
// logged-in caller owns ({listingId} + Authorization: Bearer; needs a complete profile). The browser uploads straight to
// Supabase Storage, then saves the ordered names with the normal "update" action (fields.images).

export async function POST(req: Request) {
  const sb = serverSupabase();
  if (!sb) return json({ error: "not_configured" }, 503);
  const auth = await authenticate(req, sb, "images");
  if (auth instanceof Response) return auth;
  const b = await readBody(req);
  if (b instanceof Response) return b;
  const profile = await requireProfile(sb, auth.user.id);
  if (profile instanceof Response) return profile;

  // The listing must belong to the verified user.
  const id = typeof b.listingId === "string" ? b.listingId : "";
  if (!UUID.test(id)) return json({ error: "not_found" }, 404);
  const row = await findRow(sb, `id=eq.${id}&owner_id=eq.${auth.user.id}`);
  if (row === "error") return json({ error: "store_failed" }, 502);
  if (!row) return json({ error: "not_found" }, 404);
  if (row.status !== "pending" && row.status !== "approved") return json({ error: "not_editable" }, 409);

  return signListingPhotos(sb, row, b.items);
}
