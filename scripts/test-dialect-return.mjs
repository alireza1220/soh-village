// node scripts/test-dialect-return.mjs · No Supabase or running app needed.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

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

const { loginHref, peekNext, profileHref, rememberNext } = await import("../src/lib/return-to.ts");
const { afterLoginHref } = await import("../src/lib/use-profile.ts");
const memory = new Map();
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: key => memory.delete(key),
} });

for (const lang of ["fa", "en"]) {
  const board = `/${lang}/market#pg-form-title`;
  for (const kind of ["word", "sentence"]) {
    const dest = `/${lang}/words#add-${kind}`;
    const login = new URL(loginHref(lang, dest), "https://example.invalid");
    assert.equal(login.hash, "");
    assert.equal(login.searchParams.get("next"), dest);
    for (const complete of [false, true]) {
      // Password login has an explicit return, email links only have browser storage.
      for (const next of [dest, null]) {
        rememberNext(dest);
        assert.equal(afterLoginHref(lang, complete, next), dest);
        assert.equal(peekNext(), null);
      }
    }
    assert.equal(afterLoginHref(lang, false, dest), dest, "explicit link without storage");
    rememberNext(board);
    assert.equal(afterLoginHref(lang, false, dest), dest);
    assert.equal(peekNext(), board, "an unrelated pending destination survives");
    assert.equal(afterLoginHref(lang, false, null), profileHref(lang));
    assert.equal(afterLoginHref(lang, true, null), board, "resume the board after profile setup");
  }
  for (const dest of [board, `/${lang}/words`, `/${lang}/words#add-word-extra`, `/${lang}/market#add-sentence`]) {
    assert.equal(afterLoginHref(lang, false, dest), profileHref(lang, dest));
    assert.equal(afterLoginHref(lang, true, dest), dest);
  }
  assert.equal(afterLoginHref(lang, false, "https://example.invalid/fa/words#add-word"), profileHref(lang));
  assert.equal(afterLoginHref(lang, true, null), `/${lang}/my`);
}
console.log("Sohi contribution returns passed in Persian and English.");
