import { LIMITS, type RateKind } from "@/lib/limits";
import { imagePath, MAX_FILE_BYTES } from "@/lib/listing-images";
import { readPropertyImage, removePropertyFiles, removePropertyImage, uploadPropertyImage } from "@/lib/property-images";
import {
  changeGrant, claimUsername, createProperty, exportProperties, listProperties, missingProperty,
  myUsername, ownFilter, parseProperty, propertyRows, removeGrant, sharedProperty, type PropertyRow,
} from "@/lib/property-server";
import { authenticate, json, UUID, type Row } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

// Bound both JSON and multipart bodies, including chunked requests without Content-Length.
async function readInput(req: Request): Promise<Row> {
  const type = req.headers.get("content-type") ?? "";
  const multipart = /^multipart\/form-data\b/i.test(type);
  const limit = multipart ? MAX_FILE_BYTES + 8192 : 32 * 1024;
  const tooLarge = () => json({ error: multipart ? "bad_images" : "bad_fields" }, 413);
  if (Number(req.headers.get("content-length")) > limit) throw tooLarge();
  if (!req.body) throw json({ error: "bad_json" }, 400);
  const reader = req.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const body = new Response(Buffer.concat(chunks), { headers: { "Content-Type": type } });
  if (multipart) {
    const form = await body.formData().catch(() => null);
    if (form?.get("action") !== "upload") throw json({ error: "bad_action" }, 400);
    return { action: "upload", id: form.get("id"), file: form.get("file") };
  }
  const data = await body.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw json({ error: "bad_json" }, 400);
  return data;
}

function writeBudget(action: unknown): RateKind | null {
  switch (action) {
    case "list": case "shared": case "username": case "image": case "export": return null;
    case "claim": return "property_claim";
    case "share": return "property_share";
    case "upload": return "property_upload";
    case "unshare": case "leave": return "property_revoke";
    case "create": case "update": case "delete": case "remove_image": return "property_write";
    default: throw json({ error: "bad_action" }, 400);
  }
}

async function handle(req: Request) {
  const sb = serverSupabase();
  if (!sb) return json({ error: "not_configured" }, 503);
  const auth = await authenticate(req, sb, "property");
  if (auth instanceof Response) return auth;
  const me = auth.user.id;
  const b = await readInput(req);
  const kind = writeBudget(b.action);
  if (kind) {
    const [budget] = await propertyRows<{ allowed: boolean }>(sb, "rpc/property_attempt", "POST", {
      p_kind: kind, p_ip: auth.ipHash, p_user: me, p_ip_limit: LIMITS[kind].ip, p_user_limit: LIMITS[kind].user,
    });
    if (budget?.allowed !== true) return json({ error: "rate_limited" }, 429);
  }

  switch (b.action) {
    case "list": return listProperties(sb, me);
    case "username": return json({ ok: true, username: await myUsername(sb, me) });
    case "claim": return claimUsername(sb, me, b.username);
    case "create": return createProperty(sb, me, b.fields);
  }

  if (b.action === "export" && b.id === undefined) return exportProperties(sb, me);
  if (typeof b.id !== "string" || !UUID.test(b.id)) return missingProperty();
  const id = b.id.toLowerCase();
  if (b.action === "shared") return sharedProperty(sb, me, id);
  if (b.action === "export") return exportProperties(sb, me, id);
  if (b.action === "image") return readPropertyImage(sb, me, id, b.name);
  if (b.action === "leave") return removeGrant(sb, id, me);

  // All remaining actions require this exact property to belong to the verified user.
  const path = `private_properties?${ownFilter(me, id)}`;
  const [row] = await propertyRows<PropertyRow>(sb, `${path}&select=*`);
  if (!row) return missingProperty();
  if (b.action === "update" || b.action === "delete") {
    // The version the owner saw must match both here and at write time.
    const conflict = () => json({ error: "conflict" }, 409);
    if (b.revision !== row.revision) return conflict();
    const current = `${path}&revision=eq.${row.revision}`;
    if (b.action === "update") {
      const changes = b.fields;
      if (!changes || typeof changes !== "object" || Array.isArray(changes)) return json({ error: "bad_fields" }, 400);
      // Preserve omitted notes and coordinates. Both coordinates must change together.
      if (("lat" in changes) !== ("lon" in changes)) return json({ error: "bad_fields" }, 400);
      const fields = parseProperty({ ...row, ...changes });
      if (!fields) return json({ error: "bad_fields" }, 400);
      const updated = await propertyRows(sb, current, "PATCH", fields);
      return updated.length ? json({ ok: true }) : conflict();
    }
    const [removed] = await propertyRows<PropertyRow>(sb, current, "DELETE");
    if (!removed) return conflict();
    await removePropertyFiles(sb, removed.images.map((name) => imagePath(id, name)));
    return json({ ok: true });
  }
  switch (b.action) {
    case "share": case "unshare": return changeGrant(sb, me, id, b.username, b.action === "share");
    case "upload": return uploadPropertyImage(sb, me, row, b.file);
    case "remove_image": return removePropertyImage(sb, me, row, b.name);
    default: return json({ error: "bad_action" }, 400);
  }
}

// No property record or image is part of a page render, cache component or GET URL.
export async function POST(req: Request) {
  const response = await handle(req).catch((err: unknown) =>
    err instanceof Response ? err : json({ error: "store_failed" }, 502));
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}
