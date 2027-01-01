import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { loadClient, renderClient } from "./client-render.mjs";

const { default: Connect, generateMetadata } = await import("../src/app/[lang]/connect/page.tsx");
const { SiteFooter } = await import("../src/components/site-footer.tsx");
const { default: sitemap } = await import("../src/app/sitemap.ts");
const origin = "https://www.soh-village.site";
const url = origin + "/api/mcp";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mock";
globalThis.fetch = async () => Response.json([]);
const pages = await sitemap();

let copied;
Object.defineProperty(navigator, "clipboard", {
  configurable: true, value: { async writeText(text) { copied = text; } },
});
const { CopyAddress } = loadClient("app/[lang]/connect/copy-address.tsx", {
  "@/components/market-utils": await import("../src/components/market-utils.ts"),
});
for (const lang of ["fa", "en"]) {
  const props = { params: Promise.resolve({ lang }) };
  const path = `/${lang}/connect`;
  const html = renderToStaticMarkup(await Connect(props));
  assert.ok(renderToStaticMarkup(SiteFooter({ lang })).includes(`href="${path}"`));
  assert.ok(html.includes(lang === "fa" ? "کپی نشانی" : "Copy address"));
  for (const step of ["No sign-in", "No authentication", "claude mcp add --scope user --transport http soh " + url, "codex mcp add soh --url " + url]) {
    assert.ok(html.includes(step), step);
  }
  const { alternates } = await generateMetadata(props);
  assert.equal(alternates.canonical, origin + path);
  assert.deepEqual(pages.find(page => page.url === origin + path)?.alternates, { languages: alternates.languages });

  const draw = renderClient(() => CopyAddress({ lang, url }));
  copied = undefined;
  await draw().props.children[0].props.onClick();
  assert.equal(copied, url);
  assert.ok(renderToStaticMarkup(draw()).includes(lang === "fa" ? "کپی شد" : "Copied"));
}
delete navigator.clipboard;
const blocked = renderClient(() => CopyAddress({ lang: "en", url }));
await blocked().props.children[0].props.onClick();
assert.ok(renderToStaticMarkup(blocked()).includes("Select and copy"));
console.log("MCP connection guides, copy button, footer and sitemap passed.");
