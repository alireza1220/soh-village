import { IMAGE_BUCKET } from "@/lib/listing-images";
import { keyHeaders, type serverSupabase } from "@/lib/supabase";

// Server-only helpers for the public buckets "listing-images" (default) and "avatars" (Supabase Storage REST API, service key).
type Sb = NonNullable<ReturnType<typeof serverSupabase>>;
const base = (sb: Sb) => `${sb.url}/storage/v1`;
const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

/** Mints a one-time signed upload URL (absolute) for one object path, or null on failure. */
export async function signUpload(sb: Sb, path: string, bucket: string = IMAGE_BUCKET): Promise<string | null> {
  try {
    const res = await fetch(`${base(sb)}/object/upload/sign/${bucket}/${encPath(path)}`, {
      method: "POST",
      headers: { ...keyHeaders(sb.key), "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: unknown };
    if (typeof data.url !== "string" || !data.url.includes("token=")) return null;
    // storage-js does `storageUrl + data.url`; older servers may already include /storage/v1.
    const rel = data.url.startsWith("/storage/v1") ? data.url.slice("/storage/v1".length) : data.url;
    return /^https?:\/\//.test(data.url) ? data.url : `${base(sb)}${rel.startsWith("/") ? "" : "/"}${rel}`;
  } catch {
    return null;
  }
}

/** Mints a signed READ URL (absolute) for one object of a PRIVATE bucket, valid for expiresIn seconds, or null on failure. */
export async function signRead(sb: Sb, path: string, bucket: string, expiresIn = 3600): Promise<string | null> {
  try {
    const res = await fetch(`${base(sb)}/object/sign/${bucket}/${encPath(path)}`, {
      method: "POST",
      headers: { ...keyHeaders(sb.key), "Content-Type": "application/json" },
      body: JSON.stringify({ expiresIn }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { signedURL?: unknown; signedUrl?: unknown };
    const u = typeof data.signedURL === "string" ? data.signedURL : typeof data.signedUrl === "string" ? data.signedUrl : "";
    if (!u.includes("token=")) return null;
    if (/^https?:\/\//.test(u)) return u;
    const rel = u.startsWith("/storage/v1") ? u.slice("/storage/v1".length) : u;
    return `${base(sb)}${rel.startsWith("/") ? "" : "/"}${rel}`;
  } catch {
    return null;
  }
}

export type StoredObject = { name: string; size: number; mimetype: string; /** ms since it was created; null when storage did not say */ ageMs: number | null };

/** Objects directly under prefix (e.g. "<listing id>"), paging past 100 per call up to 5000. null = storage unreachable. */
export async function listObjects(sb: Sb, prefix: string, bucket: string = IMAGE_BUCKET): Promise<StoredObject[] | null> {
  const out: StoredObject[] = [];
  try {
    for (let offset = 0; offset < 5000; offset += 100) {
      const res = await fetch(`${base(sb)}/object/list/${bucket}`, {
        method: "POST",
        headers: { ...keyHeaders(sb.key), "Content-Type": "application/json" },
        body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const items = (await res.json()) as { name?: unknown; created_at?: unknown; metadata?: { size?: unknown; mimetype?: unknown } | null }[];
      for (const it of items) {
        if (typeof it.name !== "string") continue;
        const made = typeof it.created_at === "string" ? Date.parse(it.created_at) : NaN;
        out.push({
          name: it.name,
          size: typeof it.metadata?.size === "number" ? it.metadata.size : -1,
          mimetype: typeof it.metadata?.mimetype === "string" ? it.metadata.mimetype : "",
          ageMs: Number.isNaN(made) ? null : Date.now() - made,
        });
      }
      if (items.length < 100) break;
    }
    return out;
  } catch {
    return null;
  }
}

/** Removes objects by full path inside the bucket. Best effort; true when the call succeeded. */
export async function removeObjects(sb: Sb, paths: string[], bucket: string = IMAGE_BUCKET): Promise<boolean> {
  if (!paths.length) return true;
  try {
    const res = await fetch(`${base(sb)}/object/${bucket}`, {
      method: "DELETE",
      headers: { ...keyHeaders(sb.key), "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    // An empty array also confirms an idempotent delete. A successful HTTP
    // status with an interrupted body does not acknowledge a cleanup job.
    return res.ok && Array.isArray(await res.json());
  } catch {
    return false;
  }
}
