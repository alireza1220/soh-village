import { randomBytes } from "node:crypto";
import { imagePath, isImageName, MAX_FILE_BYTES } from "@/lib/listing-images";
import { PROPERTY_LIMITS } from "@/lib/my-property";
import { missingProperty, ownFilter, propertyRows, type PropertyRow } from "@/lib/property-server";
import { json, sbHeaders, type Sb } from "@/lib/server-guard";
import { removeObjects } from "@/lib/storage";

const BUCKET = "property-images";

export async function removePropertyFiles(sb: Sb, paths: string[]) {
  if (!paths.length || !(await removeObjects(sb, paths, BUCKET))) return;
  // A failed acknowledgment leaves an idempotent retry for keepalive.
  const filter = paths.map(encodeURIComponent).join(",");
  await propertyRows(sb, `property_cleanup?path=in.(${filter})`, "DELETE").catch(() => {});
}

export async function sweepPropertyFiles(sb: Sb) {
  // Attaching a reserved path is permitted only in its first ten minutes.
  const cutoff = encodeURIComponent(new Date(Date.now() - 15 * 60_000).toISOString());
  const rows = await propertyRows<{ path: string }>(sb, `property_cleanup?select=path&created_at=lt.${cutoff}&order=created_at.asc&limit=250`);
  const paths = rows.map((r) => r.path);
  for (let i = 0; i < paths.length; i += 50) await removePropertyFiles(sb, paths.slice(i, i + 50));
}

// Access and membership come from the same current row. Never expose a Storage URL or
// pass through its cache headers. Only the server has a credential for this bucket.
export async function readPropertyImage(sb: Sb, me: string, id: string, name: unknown) {
  if (!isImageName(name)) return missingProperty();
  const own = `private_properties?select=images&${ownFilter(me, id)}`;
  const inbox = `property_inbox?select=images&id=eq.${id}&recipient_id=eq.${me}`;
  const [owned] = await propertyRows<{ images: string[] }>(sb, own);
  const row = owned ?? (await propertyRows<{ images: string[] }>(sb, inbox))[0];
  if (!row?.images.includes(name)) return missingProperty();
  const res = await fetch(`${sb.url}/storage/v1/object/authenticated/${BUCKET}/${imagePath(id, name)}`, {
    headers: sbHeaders(sb), cache: "no-store", signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const unavailable = () => json({ error: "photo_unavailable" }, 502);
  if (res?.status !== 200 || !res.body || Number(res.headers.get("content-length")) > MAX_FILE_BYTES) return unavailable();
  // No bytes go to the browser until the small, bounded file is complete.
  // A share or the photo itself can disappear while Storage is responding.
  const file = await res.blob().catch(() => null);
  if (!file?.size || file.size > MAX_FILE_BYTES) return unavailable();
  const [current] = await propertyRows<{ images: string[] }>(sb, owned ? own : inbox);
  if (!current?.images.includes(name)) return missingProperty();
  // Never relabel a proxy error page, truncated object or different format as a photo.
  if (await imageExtension(file) !== (name.endsWith(".jpg") ? "jpg" : "webp")) return unavailable();
  return new Response(file, { headers: { "Content-Type": name.endsWith(".jpg") ? "image/jpeg" : "image/webp" } });
}

async function replaceImages(sb: Sb, me: string, row: PropertyRow, images: string[]) {
  // Two simultaneous uploads must never replace each other's arrays. A failed
  // compare leaves any unattached upload on the durable cleanup queue.
  const filter = `${ownFilter(me, row.id)}&revision=eq.${row.revision}`;
  const updated = await propertyRows(sb, `private_properties?${filter}`, "PATCH", { images });
  if (!updated.length) throw json({ error: "conflict" }, 409);
}

export async function removePropertyImage(sb: Sb, me: string, row: PropertyRow, name: unknown) {
  if (!isImageName(name) || !row.images.includes(name)) return missingProperty();
  await replaceImages(sb, me, row, row.images.filter((n) => n !== name));
  await removePropertyFiles(sb, [imagePath(row.id, name)]);
  return json({ ok: true });
}

async function imageExtension(file: Blob) {
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length < 20) return null;
  if (file.type === "image/jpeg" && bytes.readUIntBE(0, 3) === 0xffd8ff && bytes.readUInt16BE(bytes.length - 2) === 0xffd9) return "jpg";
  if (file.type === "image/webp" && bytes.toString("latin1", 0, 4) === "RIFF" &&
      bytes.readUInt32LE(4) + 8 === bytes.length && /^WEBPVP8[ LX]$/.test(bytes.toString("latin1", 8, 16))) return "webp";
  return null;
}

export async function uploadPropertyImage(sb: Sb, me: string, row: PropertyRow, file: unknown) {
  if (row.images.length >= PROPERTY_LIMITS.images) return json({ error: "too_many_images" }, 400);
  if (!(file instanceof Blob)) return json({ error: "bad_images" }, 400);
  if (file.size > MAX_FILE_BYTES) return json({ error: "bad_images" }, 413);
  const ext = await imageExtension(file);
  if (!ext) return json({ error: "bad_images" }, 400);
  const name = `${randomBytes(8).toString("hex")}.${ext}`;
  const path = imagePath(row.id, name);
  await propertyRows(sb, "property_cleanup", "POST", { path });
  const res = await fetch(`${sb.url}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000),
    headers: { ...sbHeaders(sb), "Content-Type": file.type, "Cache-Control": "private, no-store" },
    body: file,
  }).catch(() => null);
  // Only attach the reserved path after Storage acknowledges that exact object.
  const stored = res?.ok ? await res.json().catch(() => null) : null;
  if (stored?.Key !== `${BUCKET}/${path}`) return json({ error: "upload_failed" }, 502);
  await replaceImages(sb, me, row, [...row.images, name]);
  return json({ ok: true, name });
}
