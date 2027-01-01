import { DIALECT_COLUMNS, DIALECT_PAGE_SIZE as STEP, dialectFromRow, type DialectEntry } from "@/lib/dialect";
import { keyHeaders, pageReadSignal, publicSupabase } from "@/lib/supabase";

export { STEP };
export type DialectPage = { page: number } & (
  | { status: "ready"; items: DialectEntry[]; more: boolean }
  | { status: "off" }
  | { status: "error" }
);

/** Match the default All filter in fetchDialect. One extra row tells us whether to link to another page. */
export async function getDialectPage(page = 1): Promise<DialectPage> {
  const sb = publicSupabase();
  if (!sb) return { status: "off", page };
  const offset = (page - 1) * STEP;
  const url = `${sb.url}/rest/v1/public_dialect_entries?select=${DIALECT_COLUMNS}&order=created_at.desc,id.desc`;
  const rows: Record<string, unknown>[] = [];
  const signal = pageReadSignal();
  try {
    // Honor a smaller PostgREST row cap without skipping entries between pages.
    while (rows.length <= STEP) {
      const response = await fetch(`${url}&limit=${STEP + 1 - rows.length}&offset=${offset + rows.length}`, {
        headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" }, cache: "no-store", signal,
      });
      if (response.status === 404) return { status: "off", page };
      if (response.status === 416) break;
      if (!response.ok) return { status: "error", page };
      const batch: unknown = await response.json();
      if (!Array.isArray(batch)) return { status: "error", page };
      if (!batch.length) break;
      rows.push(...batch);
      const total = Number(response.headers.get("content-range")?.split("/")[1]);
      if (offset + rows.length >= total) break;
    }
    return { status: "ready", page, items: rows.slice(0, STEP).map(dialectFromRow), more: rows.length > STEP };
  } catch {
    return { status: "error", page };
  }
}
