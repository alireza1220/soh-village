import { ORDER_COLUMNS, PLACEMENT_COLUMNS } from "@/lib/site-layout";
import { keyHeaders, publicSupabase } from "@/lib/supabase";
import { boundedJson } from "./bounded-json";

// Never pass a caller-supplied table, selection, query or credentials to PostgREST.
const views = {
  words: "public_dialect_entries?select=id,kind,soh,meaning_fa,meaning_en,note,confirmed",
  dictionary: "public_site_placements?select=item_key,hidden_in&item_key=eq.words%2F_dialect",
  posts: "public_posts?select=id,kind,title_fa,title_en,body_fa,body_en,published_at,created_at&kind=in.(news,blog)",
  people: "public_site_places?section=eq.people&select=id,section,title_fa,title_en,text_fa,text_en,source",
  tourism: "public_site_places?section=eq.tourism&select=id,section,title_fa,title_en,text_fa,text_en,source",
  placements: `public_site_placements?select=${PLACEMENT_COLUMNS}`,
  orders: `public_site_orders?select=${ORDER_COLUMNS}`,
  map: "public_map_features?select=id,kind,name_fa,name_en,cat,note_fa,note_en,lat,lon,hidden",
};
type View = keyof typeof views;
export type Row = Record<string, unknown>;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function anonymousProject() {
  const sb = publicSupabase();
  if (!sb || sb.anon.startsWith("sb_secret_")) throw new Error("Public access unavailable");
  // Also fail closed if a privileged legacy JWT was put in the public setting by mistake.
  if (sb.anon.startsWith("eyJ")) {
    const claims = JSON.parse(Buffer.from(sb.anon.split(".")[1], "base64url").toString());
    if (claims.role !== "anon") throw new Error("Expected an anonymous project key");
  }
  return sb;
}

// A caller can stop waiting without cancelling another caller's scan or index build.
export function waitFor<T>(load: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    load.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

// Share only in-flight scans. The scan has its own deadline, independent of
// how much time the first caller spent on visibility checks or cache rechecks.
const pending = new Map<View, Promise<Row[]>>();
export function sharedView(view: View): Promise<Row[]> {
  let load = pending.get(view);
  if (!load) {
    load = scan(view, AbortSignal.timeout(5000)).finally(() => pending.delete(view));
    pending.set(view, load);
  }
  return load;
}

export async function readView(view: View, signal: AbortSignal, ids?: string[]): Promise<Row[]> {
  signal.throwIfAborted();
  return ids ? scan(view, signal, ids) : waitFor(sharedView(view), signal);
}

// A partial page is not proof of EOF. Count when possible and otherwise walk
// until an empty response. In particular, never treat a missing view as empty.
async function scan(view: View, signal: AbortSignal, ids?: string[]): Promise<Row[]> {
  const sb = anonymousProject();
  const key = view === "placements" || view === "dictionary" ? "item_key" : view === "orders" ? "list_key" : "id";
  if (ids && (!ids.length || ids.length > 8 || ids.some(id => !uuid.test(id)))) throw new Error("Invalid selection");
  const query = views[view] + (ids ? `&id=in.(${ids.join(",")})` : "");
  const url = `${sb.url}/rest/v1/${query}&order=${key}.asc&limit=1000`;
  const rows: Row[] = [];
  const seen = new Set<string>();
  let remaining = 8 * 1024 * 1024;
  let total: number | undefined;
  for (let page = 0; page < 20; page++) {
    signal.throwIfAborted();
    const response = await fetch(`${url}&offset=${rows.length}`, {
      headers: { ...keyHeaders(sb.anon), Prefer: "count=exact" },
      signal, cache: "no-store", redirect: "error",
    });
    const range = response.headers.get("content-range");
    if (response.status === 416 && rows.length && total === undefined && range === `*/${rows.length}`) return rows;
    if (!response.ok) throw new Error(`Public read failed (${view}, HTTP ${response.status})`);
    const { data, bytes } = await boundedJson(response, remaining, signal);
    remaining -= bytes;
    if (!Array.isArray(data) || data.length > 1000) throw new Error("Invalid page");
    if (range !== null) {
      const match = /^(?:(\d+)-(\d+)|\*)\/(\d+|\*)$/.exec(range);
      if (!match || (match[1] && (+match[1] !== rows.length || +match[2] !== rows.length + data.length - 1))) {
        throw new Error("Invalid range");
      }
      if (match[3] !== "*") {
        const count = +match[3];
        if ((total !== undefined && total !== count) || count > 20000) throw new Error("Invalid count");
        total = count;
      }
    }
    for (const row of data) {
      const id = row?.[key];
      if (typeof id !== "string" || !id || seen.has(id)) throw new Error("Invalid or repeated key");
      if ((view === "words" || view === "posts") && !uuid.test(id)) throw new Error("Invalid page ID");
      seen.add(id);
      rows.push(row);
    }
    if (total !== undefined && (rows.length > total || (!data.length && rows.length < total))) {
      throw new Error("Incomplete page");
    }
    if (!data.length || rows.length === total) return rows;
  }
  throw new Error("Scan exceeded page budget");
}
