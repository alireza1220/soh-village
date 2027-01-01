import { keyHeaders, publicSupabase } from "@/lib/supabase";

type ReadOptions = { next?: { tags: string[]; revalidate: number }; signal?: AbortSignal };

/** Anonymous, ordered reads of a public view. Supabase may cap each response
 * below the requested limit. Advance by the number of rows actually received. */
export async function publicRows(query: string, { next, signal = AbortSignal.timeout(8000) }: ReadOptions = {}): Promise<Record<string, unknown>[]> {
  const sb = publicSupabase();
  if (!sb) return [];
  const rows: Record<string, unknown>[] = [];
  for (;;) {
    const response = await fetch(`${sb.url}/rest/v1/${query}&limit=1000&offset=${rows.length}`, {
      headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" },
      ...(next ? { next } : { cache: "no-store" as const }),
      signal,
    });
    if (response.status === 404) return []; // View not installed yet.
    if (response.status === 416 && rows.length) return rows; // Past the final range.
    if (!response.ok) throw new Error(`Public data unavailable (${response.status})`);
    const batch: unknown = await response.json();
    if (!Array.isArray(batch)) throw new Error("Expected a list of public records");
    if (!batch.length) return rows;
    // When the server omits the total, read to the end even under a small
    // row cap. Don't spin if an upstream cache ignores the offset.
    if (rows.length && batch[0].id === rows[0].id) throw new Error("Repeated public data page");
    rows.push(...batch);
    const total = Number(response.headers.get("content-range")?.split("/")[1]);
    if (rows.length >= total) return rows;
  }
}
