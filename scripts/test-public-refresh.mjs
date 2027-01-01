// Browser refreshes must distinguish a failed read from an empty result.
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { loadClient, renderClient } from "./client-render.mjs";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
const { useLatestListings } = loadClient("lib/use-latest-listings.ts");
const { useFeatures } = loadClient("components/soh-map/use-map-data.ts");
const { DialectClient } = loadClient("components/dialect/dialect-client.tsx", {
  "@/components/use-session": { useSession: () => ({ ready: true }) },
});
const fail = () => new Response(null, { status: 500 });
const ad = { id: "new", type: "sell", category: "fruit", title: "New ad", created_at: "2026-01-01" };
const old = [{ id: "old" }];

globalThis.fetch = async url => {
  const board = new URL(url).searchParams.get("board");
  if (board === "eq.market") return fail();
  return Response.json(board === "eq.needs" ? [] : [ad]);
};
const latest = renderClient(() => useLatestListings({ market: old, needs: old }));
assert.deepEqual(latest().needs, old);
await setImmediate();
const refreshed = latest();
assert.deepEqual(refreshed.market, old);
assert.deepEqual(refreshed.needs, []);
assert.equal(refreshed.careers[0].id, "new");
latest.unmount();

// Fetch every map page under a small PostgREST cap. Keep the initial map if a later page fails.
for (const success of [true, false]) {
  globalThis.fetch = async (url, { headers }) => {
    const n = Number(new URL(url).searchParams.get("offset"));
    if (n && !success) return fail();
    return Response.json([{ id: String(n) }], {
      headers: headers.Prefer === "count=exact" ? { "Content-Range": `${n}-${n}/2` } : {},
    });
  };
  const map = renderClient(() => useFeatures(old));
  assert.deepEqual(map().features, old);
  await setImmediate();
  assert.deepEqual(map().features.map(f => f.id), success ? ["0", "1"] : ["old"]);
  map.unmount();
}

const { MarketBoard } = loadClient("components/market-board.tsx", {
  "@/lib/use-live-listings": loadClient("lib/use-live-listings.ts"),
  "@/lib/use-site-layout": { useFormHidden: () => () => false },
  "./market-detail": { MarketDetail: "detail" },
});
const location = new URL("https://example.invalid/en/market#ad=new");
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null } });
globalThis.window = Object.assign(new EventTarget(), {
  location, history: { replaceState: (_, __, path) => { location.href = new URL(path, location).href; } },
});
globalThis.fetch = async () => Response.json([ad]);
const initial = { today: "2026-01-01", listings: [] };
const board = renderClient(() => MarketBoard({ lang: "en", board: "market", initial }));
board(); // read the URL on mount
board(); // the shared ad is missing from the initial server snapshot
assert.equal(location.hash, "#ad=new");
await setImmediate();
assert.equal(board().props.children.find(c => c?.type === "detail")?.props.l.id, "new");
board.unmount();

location.hash = "";
for (const status of [404, 500, 200]) {
  globalThis.fetch = async () => Response.json([], { status });
  const initial = { page: 1, status: "ready", more: true, items: [{ id: "word", kind: "word", soh: "sample" }] };
  const child = DialectClient({ lang: "en", initial });
  const draw = renderClient(() => child.type(child.props));
  assert.match(renderToStaticMarkup(draw()), /words\/word/);
  await setImmediate();
  const after = renderToStaticMarkup(draw());
  if (status === 200) assert.doesNotMatch(after, /words\/word|Try again/);
  else {
    assert.match(after, /words\/word/);
    assert.match(after, /Try again/);
    assert.match(after, /page=2/);
  }
  draw.unmount();
}

const photos = loadClient("lib/use-site-photos.ts", { react: { useContext: () => old } });
globalThis.fetch = fail;
const gallery = renderClient(photos.useSitePhotos);
assert.deepEqual(gallery(), old);
await setImmediate();
assert.deepEqual(gallery(), old, "first failed read keeps the photos in the HTML");
for (const result of ["complete", "partial", "empty", "failed"]) {
  globalThis.fetch = async (url, { headers }) => {
    if (result === "empty") return Response.json([]);
    const n = Number(new URL(url).searchParams.get("offset"));
    if (result === "failed" || (result === "partial" && n)) return fail();
    return Response.json([{ id: result + n }], {
      headers: headers.Prefer === "count=exact" ? { "Content-Range": `${n}-${n}/2` } : {},
    });
  };
  photos.reloadSitePhotos();
  await setImmediate();
  assert.deepEqual(gallery().map(p => p.id), ["complete", "partial"].includes(result) ? ["complete0", "complete1"] : []);
}
gallery.unmount();
console.log("Board, home ad, map, gallery and dictionary refreshes passed.");
