// First HTML and browser refreshes read the same public columns. Contact details stay behind the contact action.
import { BOARD_IDS, type BoardId } from "@/lib/boards";
import { imageUrl, isImageName } from "@/lib/listing-images";
import type { Listing, ListingType } from "@/lib/market";
import { avatarUrl, isAvatarPath } from "@/lib/profile";
import { keyHeaders, pageReadSignal, publicSupabase } from "@/lib/supabase";

const PREVIEW = "id,type,category,title,price,area,images,created_at,expires_at,board,poster_verified";
const COLUMNS = PREVIEW + ",quantity,available,details,poster_first_name,poster_avatar";

async function readListings(board: BoardId, today: string, preview: boolean): Promise<Listing[]> {
  const sb = publicSupabase();
  if (!sb) return [];
  const query = new URLSearchParams({
    select: preview ? PREVIEW : COLUMNS, board: `eq.${board}`, or: `(expires_at.is.null,expires_at.gte.${today})`,
    order: "created_at.desc", limit: preview ? "4" : "200",
  });
  const res = await fetch(`${sb.url}/rest/v1/public_listings?${query}`, {
    headers: keyHeaders(sb.anon), cache: "no-store", signal: pageReadSignal(5000),
  });
  if (!res.ok) throw new Error(String(res.status));
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error("bad listings");
  const s = (v: unknown) => (v == null ? undefined : String(v));
  return (rows as Record<string, unknown>[]).filter((r) => !r.expires_at || String(r.expires_at).slice(0, 10) >= today).map((r) => {
    const id = String(r.id);
    const names = Array.isArray(r.images) ? r.images.filter(isImageName) : [];
    const images = (preview ? names.slice(0, 1) : names).map((n) => ({ full: imageUrl(sb.url, id, n, "full"), thumb: imageUrl(sb.url, id, n, "thumb") }));
    const first = s(r.poster_first_name);
    const av = r.poster_avatar;
    return {
      id, board, type: r.type as ListingType, category: String(r.category), title: String(r.title),
      quantity: s(r.quantity), price: s(r.price), area: String(r.area ?? ""), available: s(r.available), details: s(r.details),
      verified: r.poster_verified === true,
      postedAt: String(r.created_at).slice(0, 10), expiresAt: r.expires_at ? String(r.expires_at).slice(0, 10) : "2099-12-31",
      images: images.length ? images : undefined,
      poster: first ? { firstName: first, avatarUrl: isAvatarPath(av) ? avatarUrl(sb.url, av) : undefined } : undefined,
    };
  });
}

export type BoardSnapshot = { today: string; listings: Listing[] | null };

export async function readBoard(board: BoardId): Promise<BoardSnapshot> {
  const today = new Date().toISOString().slice(0, 10);
  return { today, listings: await readListings(board, today, false).catch(() => null) };
}

export type LatestListings = Partial<Record<BoardId, Listing[]>>;

/** Omit failed boards so a refresh only replaces previews it actually read, including empty ones. */
export async function readLatestListings(): Promise<LatestListings | null> {
  const today = new Date().toISOString().slice(0, 10);
  const results = await Promise.all(BOARD_IDS.map((board) => readListings(board, today, true).catch(() => null)));
  if (results.every((r) => !r)) return null;
  return Object.fromEntries(BOARD_IDS.flatMap((board, i) => results[i] ? [[board, results[i]]] : []));
}
