import { line, text } from "@/lib/dialect";
import { isLat, isLon } from "@/lib/map-features";
import { normalizeUsername, PROPERTY_LIMITS, type PropertyFields, type PropertyRecord } from "@/lib/my-property";
import { json, sbHeaders, type Row, type Sb } from "@/lib/server-guard";

export type PropertyRow = PropertyFields & { id: string; images: string[]; revision: number };
type InboxRow = Omit<PropertyRow, "revision"> & { owner_username: string };
type Grant = { property_id: string; username: string };
export const missingProperty = () => json({ error: "not_found" }, 404);
export const ownFilter = (me: string, id: string) => `owner_id=eq.${me}&id=eq.${id}`;

// PostgREST errors can include a whole offending row. Never forward or log them.
// Fail closed, with one response boundary in the POST handler.
export async function propertyRows<T = Row>(
  sb: Sb, path: string, method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: object,
): Promise<T[]> {
  const res = await fetch(`${sb.url}/rest/v1/${path}`, {
    method, cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { ...sbHeaders(sb), "Content-Type": "application/json", Prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    if (res.status === 404) throw json({ error: "not_configured" }, 503);
    const { code, message } = await res.json().catch(() => ({}));
    if (code === "23505" && path === "property_usernames") throw json({ error: "username_taken" }, 409);
    if (code === "23505" && path === "property_shares") return []; // already granted
    if (code === "23503" && path === "property_shares") throw json({ error: "share_failed" }, 400);
    if (code === "23503" && (path === "private_properties" || path === "property_usernames")) {
      throw json({ error: "unauthorized" }, 401);
    }
    if (code === "23514" && ["too_many", "too_many_shares", "share_failed"].includes(message)) {
      throw json({ error: message }, 400);
    }
    throw json({ error: "store_failed" }, 502);
  }
  const rows = await res.json();
  if (!Array.isArray(rows)) throw json({ error: "store_failed" }, 502);
  return rows;
}

export function parseProperty(input: unknown): PropertyFields | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { title, specification = "", details = "", lat = null, lon = null } = input as Row;
  if (typeof title !== "string" || !line(title) || title.length > PROPERTY_LIMITS.title ||
      typeof specification !== "string" || specification.length > PROPERTY_LIMITS.specification ||
      typeof details !== "string" || details.length > PROPERTY_LIMITS.details) return null;
  if (!(lat === null && lon === null) && !(isLat(lat) && isLon(lon))) return null;
  return { title: line(title), specification: text(specification), details: text(details), lat, lon };
}

function record(row: PropertyRow | InboxRow, owner: string | null, sharedWith: string[] = []): PropertyRecord {
  const { id, title, specification, details, lat, lon, images } = row;
  return { id, title, specification, details, lat, lon, images, owner, sharedWith };
}

export async function myUsername(sb: Sb, me: string) {
  const [row] = await propertyRows<{ username: string }>(sb, `property_usernames?select=username&user_id=eq.${me}`);
  return row?.username ?? null;
}

export async function claimUsername(sb: Sb, me: string, input: unknown) {
  const username = normalizeUsername(input);
  if (!username) return json({ error: "bad_username" }, 400);
  const existing = await myUsername(sb, me);
  // The original claim may have succeeded even if the response was interrupted.
  if (existing === username) return json({ ok: true, username });
  if (existing) return json({ error: "username_taken" }, 409);
  await propertyRows(sb, "property_usernames", "POST", { user_id: me, username });
  return json({ ok: true, username });
}

const ownedRows = (sb: Sb, me: string, id?: string) =>
  propertyRows<PropertyRow>(sb, `private_properties?select=*&owner_id=eq.${me}${id ? `&id=eq.${id}` : ""}&order=created_at.desc,id.asc`);

export async function listProperties(sb: Sb, me: string) {
  const [username, mine, grants] = await Promise.all([
    myUsername(sb, me),
    ownedRows(sb, me),
    propertyRows<Grant>(sb, `property_access?select=property_id,username&owner_id=eq.${me}`),
  ]);
  // Read grants last, so slow owner queries cannot hold a stale inbox open.
  const shared = await propertyRows<Pick<InboxRow, "id" | "title" | "owner_username" | "lat" | "images">>(sb,
    `property_inbox?select=id,title,owner_username,lat,images&recipient_id=eq.${me}&order=created_at.desc,id.asc`);
  return json({
    ok: true, username,
    mine: mine.map((p) => ({
      ...record(p, username, grants.filter((g) => g.property_id === p.id).map((g) => g.username)),
      revision: p.revision,
    })),
    shared: shared.map(({ id, title, owner_username, lat, images }) =>
      ({ id, title, owner: owner_username, pinned: lat !== null, photoCount: images.length })),
  });
}

// Check the current grant and fetch only the selected record on every open and poll.
export async function sharedProperty(sb: Sb, me: string, id: string) {
  const [row] = await propertyRows<InboxRow>(sb,
    `property_inbox?select=id,title,specification,details,lat,lon,images,owner_username&recipient_id=eq.${me}&id=eq.${id}`);
  return row ? json({ ok: true, property: record(row, row.owner_username) }) : missingProperty();
}

export async function exportProperties(sb: Sb, me: string, id?: string) {
  const rows = await ownedRows(sb, me, id);
  if (id && !rows.length) return missingProperty();
  return json({ ok: true, properties: rows.map((p) => record(p, null)) });
}

export async function createProperty(sb: Sb, me: string, input: unknown) {
  const fields = parseProperty(input);
  if (!fields) return json({ error: "bad_fields" }, 400);
  const mine = await propertyRows(sb, `private_properties?select=id&owner_id=eq.${me}&limit=${PROPERTY_LIMITS.max}`);
  if (mine.length >= PROPERTY_LIMITS.max) return json({ error: "too_many" }, 400);
  const [row] = await propertyRows(sb, "private_properties", "POST", { owner_id: me, ...fields });
  return json({ ok: true, id: row.id });
}

// A recipient can only relinquish their own grant. An owner resolves the target
// of a revocation through their existing grants, never through a directory.
export async function removeGrant(sb: Sb, id: string, recipient: string) {
  const rows = await propertyRows(sb, `property_shares?property_id=eq.${id}&recipient_id=eq.${recipient}`, "DELETE");
  return rows.length ? json({ ok: true }) : missingProperty();
}

export async function changeGrant(sb: Sb, me: string, id: string, input: unknown, grant: boolean) {
  const username = normalizeUsername(input);
  if (!username) return json({ error: "bad_username" }, 400);
  const access = await propertyRows<{ username: string; recipient_id: string }>(sb,
    `property_access?select=username,recipient_id&owner_id=eq.${me}&property_id=eq.${id}`);
  const current = access.find((g) => g.username === username);
  if (!grant) return current ? removeGrant(sb, id, current.recipient_id) : missingProperty();
  if (current) return json({ ok: true });
  if (access.length >= PROPERTY_LIMITS.shares) return json({ error: "too_many_shares" }, 400);
  if (!(await myUsername(sb, me))) return json({ error: "username_required" }, 400);
  const [target] = await propertyRows<{ user_id: string }>(sb, `property_usernames?select=user_id&username=eq.${username}`);
  if (!target || target.user_id === me) return json({ error: "share_failed" }, 400);
  await propertyRows(sb, "property_shares", "POST", { property_id: id, recipient_id: target.user_id });
  return json({ ok: true });
}
