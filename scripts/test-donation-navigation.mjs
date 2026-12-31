// Run with node scripts/test-donation-navigation.mjs. No server or database needed.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Resolve Next's @/ alias and extensionless TypeScript imports in Node.
const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(name, context, next) {
    if (name.startsWith("@/")) return next(new URL(name.slice(2) + ".ts", src).href, context);
    if (context.parentURL?.endsWith(".ts") && name.startsWith("./") && !/\.\w+$/.test(name)) {
      return next(name + ".ts", context);
    }
    return next(name, context);
  },
});

const { resolveNav } = await import("../src/lib/nav.ts");
const { buildIndex, search } = await import("../src/lib/search-index.ts");
const donationPaths = (index) => index.entries.map(e => e.path).filter(p => /^donate(\/|$)/.test(p)).sort();
const original = process.env.SOH_DONATIONS_ENABLED;
try {
  // Reuse the same module and input objects so the cached index must follow both transitions.
  for (const value of [undefined, "1", "0", "1", "true"]) {
    if (value === undefined) delete process.env.SOH_DONATIONS_ENABLED;
    else process.env.SOH_DONATIONS_ENABLED = value;
    const enabled = value === "1";
    const index = buildIndex(undefined, undefined, undefined, enabled);
    assert.deepEqual(donationPaths(index), enabled ? ["donate", "donate/notifications", "donate/report"] : []);
    for (const [lang, term] of [["fa", "همیاری"], ["en", "donation"]]) {
      const links = resolveNav(lang).flatMap(group => group.items);
      assert.ok(links.every(link => link.label && link.href));
      assert.ok(links.some(link => link.href === `/${lang}/contribute`));
      assert.equal(links.some(link => link.href === `/${lang}/donate`), enabled, `${lang} nav with flag ${value}`);
      const hits = search(index, term, lang).guide;
      assert.equal(hits.some(hit => hit.entry.path === "donate"), enabled, `${lang} search with flag ${value}`);
    }
    // Without the server-provided boolean the client index must always default to off.
    assert.deepEqual(donationPaths(buildIndex()), []);
  }
} finally {
  if (original === undefined) delete process.env.SOH_DONATIONS_ENABLED;
  else process.env.SOH_DONATIONS_ENABLED = original;
}
console.log("Donation navigation, bilingual search and cache changes passed.");
