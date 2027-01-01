// Check the dictionary HTML before hydration, using a local stand-in for the public view.
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./register-tsx.mjs";

const { getDialectPage, STEP } = await import("../src/lib/dialect-list-server.ts");
const { DialectClient } = await import("../src/components/dialect/dialect-client.tsx");
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
const rows = Array.from({ length: STEP * 2 }, (_, i) => ({
  id: String(i), kind: i < STEP ? "word" : "sentence", soh: `نمونه ${i}`, meaning_en: `sample ${i}`, confirmed: i < STEP,
}));
globalThis.fetch = async url => {
  const { pathname, searchParams: q } = new URL(url);
  assert.equal(pathname, "/rest/v1/public_dialect_entries");
  assert.equal(q.get("order"), "created_at.desc,id.desc");
  const offset = Number(q.get("offset"));
  // Even if the upstream caps responses at five rows, page boundaries must remain stable.
  return Response.json(rows.slice(offset, offset + Math.min(5, Number(q.get("limit")))));
};
for (const lang of ["fa", "en"]) {
  const render = async page => renderToStaticMarkup(createElement(DialectClient, { lang, initial: await getDialectPage(page) }));
  const first = await render(1), second = await render(2);
  assert.ok(first.includes(`href="/${lang}/words?page=2#entries"`));
  assert.ok(second.includes(`href="/${lang}/words#entries"`));
  assert.ok(!second.includes("?page=3"));
  assert.equal((first.match(/class="dl-card"/g) ?? []).length, STEP);
  assert.equal((second.match(/class="dl-card"/g) ?? []).length, STEP);
  const label = lang === "fa" ? "تأییدنشده" : "Not confirmed";
  assert.ok(!first.includes(label) && second.includes(label));
  for (const [i, row] of rows.entries()) {
    const html = i < STEP ? first : second;
    assert.ok(html.includes(`href="/${lang}/words/${row.id}">${row.soh}</a>`) && html.includes(row.meaning_en));
  }
}
console.log("Bilingual word and sentence HTML, entry links, confirmation and paging passed.");
