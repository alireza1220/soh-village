// Exercise the real metadata routes with small, capped public-view responses.
import assert from "node:assert/strict";
import "./register-tsx.mjs";

const { default: sitemap } = await import("../src/app/sitemap.ts");
const { default: robots } = await import("../src/app/robots.ts");
const entryPage = await import("../src/app/[lang]/words/[id]/page.tsx");
const { dialectMetadata } = await import("../src/lib/dialect-metadata.ts");
const { sections } = await import("../src/lib/site.ts");

const origin = "https://www.soh-village.site";
const id = "11111111-2222-3333-4444-555555555555";
const entry = { id, kind: "word", soh: "نمونه", meaning_fa: "پهن کردن", meaning_en: "lay out", confirmed: false };
const views = {
  public_dialect_entries: [entry, ...Array.from({ length: 12 }, (_, i) => ({ id: `sample-${i}` }))],
  public_posts: ["event", "news", "book", "blog"].map(kind => ({ kind, id: kind })),
  public_forum_threads: [{ id: "topic" }],
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anonymous";
globalThis.fetch = async (url, options) => {
  const { pathname, searchParams: q } = new URL(url);
  const view = views[pathname.split("/").pop()];
  assert.ok(view && q.has("order"));
  assert.equal(options.headers.apikey, "anonymous");
  assert.equal(options.cache, "no-store");
  const rows = view.filter(r => !q.has("id") || q.get("id") === "eq." + r.id);
  const start = Number(q.get("offset"));
  return Response.json(rows.slice(start, start + 3), { headers: { "Content-Range": `*/${rows.length}` } });
};

const { rules, sitemap: location } = robots();
assert.equal(location, origin + "/sitemap.xml");
assert.equal(rules.userAgent, "*");
assert.equal(rules.allow, "/");
assert.ok(rules.disallow.includes("/api/"));
const urls = await sitemap();
const paths = new Set(urls.map(r => r.url.slice(origin.length)));
assert.equal(paths.size, urls.length);
for (const lang of ["fa", "en"]) {
  for (const path of ["", "book", "contact", "credits", "contribute", "photos", "map", "references", "forum", "news",
    ...sections.map(s => s.slug), "words?page=2", "news/blog", "news/news", "news/event", "book/book", "forum/topic",
    ...views.public_dialect_entries.map(e => "words/" + e.id)]) {
    assert.ok(paths.has(`/${lang}${path && "/" + path}`), path);
  }
  for (const path of ["login", "manage", "reset-password", "my", "my-property", "admin", "profile"]) {
    assert.ok(rules.disallow.includes(`/${lang}/${path}`) && !paths.has(`/${lang}/${path}`));
  }
  const meta = await entryPage.generateMetadata({ params: Promise.resolve({ lang, id }) });
  assert.ok(meta.title.startsWith(lang === "fa" ? "«پهن کردن» به سُهی" : '"lay out" in Sohi'));
  assert.ok(meta.description.includes(lang === "fa" ? "تأییدنشده" : "Not confirmed"));
  assert.equal(meta.alternates.canonical, origin + "/" + lang + "/words/" + id);
  assert.deepEqual(meta.alternates.languages, urls.find(u => u.url === meta.alternates.canonical).alternates.languages);
}
for (const { url, alternates } of urls) {
  for (const lang of ["fa", "en"]) assert.equal(alternates.languages[lang], url.replace(/\/(fa|en)\b/, "/" + lang));
}
const term = { id, kind: "word", soh: "</script>", meaningFa: "معنی", meaningEn: "", confirmed: true };
const { title, jsonLd } = dialectMetadata(term, "en");
assert.ok(title.includes(term.meaningFa) && !jsonLd.includes("<"));
assert.equal(JSON.parse(jsonLd)["@type"], "DefinedTerm");
assert.equal(JSON.parse(dialectMetadata({ ...term, kind: "sentence" }, "fa").jsonLd)["@type"], "WebPage");
views.public_dialect_entries.shift();
assert.ok(!(await sitemap()).some(u => u.url.includes(id)));
for (const key of [id, "invalid"]) {
  await assert.rejects(entryPage.default({ params: Promise.resolve({ lang: "en", id: key }) }), e => e.digest?.endsWith(";404"));
}
console.log("Sitemap, robots, dictionary metadata, structured data and removals passed.");
