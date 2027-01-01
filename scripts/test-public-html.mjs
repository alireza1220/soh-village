// Exercise server output with public view data and no browser or JavaScript effects.
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import "./register-tsx.mjs";

const { default: Home } = await import("../src/app/[lang]/page.tsx");
const { default: Section } = await import("../src/app/[lang]/[section]/page.tsx");
const { default: MapPage } = await import("../src/app/[lang]/map/page.tsx");
const { readLatestListings } = await import("../src/lib/public-listings.ts");
const { LatestAds } = await import("../src/components/home/latest-ads.tsx");
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";

async function render(page, section, lang = "fa") {
  const props = { params: Promise.resolve({ lang, section }), searchParams: Promise.resolve({}) };
  return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: {} }, await page(props)));
}

// Cold server: neither an upstream failure nor a stalled request can block the page.
async function checkFallbacks() {
  await Promise.all(["", "words", "market", "careers", "property", "needs"].map(async section => {
    const html = await render(section ? Section : Home, section);
    const marker = !section ? 'id="hm-intro-title"' : section === "words" ? 'id="entries"' : `data-board="${section}"`;
    assert.ok(html.includes(marker), `missing ${marker}`);
  }));
}
globalThis.fetch = async () => new Response(null, { status: 500 });
await checkFallbacks();
globalThis.fetch = (_, { signal }) => new Promise((_, reject) => {
  signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
});
let timer;
try {
  await Promise.race([
    checkFallbacks(),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Server waits too long for optional data")), 3000); }),
  ]);
} finally {
  clearTimeout(timer);
}

const views = {
  public_site_placements: [{ item_key: "p:hide", hidden_in: ["people"] }],
  public_site_places: [
    { id: "show", section: "people", title_en: "Sample", text_en: "**Visible bio**" },
    { id: "hide", section: "people", title_en: "Hidden bio" },
  ],
  public_site_photos: [
    { id: "one", section: "people", place_key: "p:show", caption_en: "Public caption", file: "one.jpg" },
    { id: "two", section: "people", place_key: "p:hide", caption_en: "Hidden caption", file: "two.jpg" },
  ],
  public_listings: [
    { id: "1", title: "Public listing", details: "Test description", type: "sell", area: "Soh", category: "fruit", created_at: "2026-12-31", phone: "Private field" },
    { id: "2", title: "Old listing", expires_at: "2000-01-01" },
    ...Array.from({ length: 24 }, (_, i) => ({ id: "more" + i, title: "More " + i, type: "sell", category: "fruit", created_at: "2026-12-30" })),
  ],
  public_map_features: [{ id: "example", kind: "place", name_en: "Sample landmark", lat: 33, lon: 51, note_en: "Test map note" }],
};
globalThis.fetch = async url => {
  const { pathname, searchParams } = new URL(url);
  const data = views[pathname.split("/").pop()] ?? [];
  const offset = Number(searchParams.get("offset"));
  return Response.json(data.slice(offset, offset + Number(searchParams.get("limit"))), { headers: { "Content-Range": `0-0/${data.length}` } });
};
for (const lang of ["fa", "en"]) {
  const people = await render(Section, "people", lang);
  assert.match(people, /<strong>Visible bio<\/strong>/);
  assert.match(people, /Public caption/);
  assert.doesNotMatch(people, /Hidden bio|Hidden caption/);
  const board = await render(Section, "market", lang);
  assert.match(board, /More 23/);
  assert.match(board, /Test description/);
  const latest = renderToStaticMarkup(createElement(LatestAds, { lang, initial: await readLatestListings() }));
  for (const page of [board, latest]) {
    assert.match(page, /Public listing/);
    assert.doesNotMatch(page, /Old listing|Private field/);
  }
  const map = await render(MapPage, "map", lang);
  assert.match(map, /Sample landmark/);
  assert.match(map, /Test map note/);
}
globalThis.fetch = async () => new Response(null, { status: 503 });
const cached = await render(Section, "people", "en");
assert.match(cached, /Visible bio/);
assert.doesNotMatch(cached, /Hidden bio/);
console.log("Public HTML, cold-start fallback, timeout and saved layout checks passed.");
