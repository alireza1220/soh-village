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

const { isDialectContribution, loginHref, pageLoginHref, peekNext, profileHref, rememberEmailNext, rememberNext, safeNext, takeEmailNext } = await import("../src/lib/return-to.ts");
const { afterLoginHref } = await import("../src/lib/use-profile.ts");
const memory = new Map();
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: key => memory.delete(key),
} });

for (const lang of ["fa", "en"]) {
  const board = `/${lang}/market#pg-form-title`;
  const callback = (type = "login") => takeEmailNext(lang, type, peekNext());
  for (const kind of ["word", "sentence"]) {
    const dest = `/${lang}/words#add-${kind}`;
    const login = new URL(loginHref(lang, dest), "https://example.invalid");
    assert.equal(login.hash, "");
    assert.equal(login.searchParams.get("next"), dest);
    for (const complete of [false, true]) {
      // Password login has an explicit return, email links only have browser storage.
      for (const next of [dest, null]) {
        rememberNext(dest);
        assert.equal(afterLoginHref(lang, complete, next ?? callback()), dest);
        assert.equal(peekNext(), null);
      }
    }
    assert.equal(afterLoginHref(lang, false, dest), dest, "explicit link without storage");
    rememberNext(board);
    assert.equal(afterLoginHref(lang, false, dest), dest);
    assert.equal(peekNext(), board, "an unrelated pending destination survives");
    const profile = afterLoginHref(lang, false, callback());
    assert.equal(profile, profileHref(lang, board));
    assert.equal(afterLoginHref(lang, true, new URL(profile, login).searchParams.get("next")), board, "resume the board after profile setup");
  }
  for (const dest of [`/${lang}/words`, `/${lang}/words#add-word-extra`, `/${lang}/market#add-sentence`]) {
    assert.equal(isDialectContribution(dest), false);
  }
  for (const id of ["market", "property", "careers", "needs"]) {
    const dest = `/${lang}/${id}#pg-form-title`;
    rememberNext(dest);
    assert.equal(afterLoginHref(lang, false, dest), profileHref(lang, dest));
    assert.equal(peekNext(), dest, "profile setup must preserve the posting destination");
    assert.equal(afterLoginHref(lang, true, dest), dest);
    assert.equal(peekNext(), null);
  }
  for (const page of ["", "/words#dictionary", "/people?tab=all#card-people-seyed-ali-safavi-sohi",
    "/history#place-123", "/admin#posts", "/profile", "/market?q=" + encodeURIComponent("آ".repeat(75))]) {
    const dest = `/${lang}${page}`;
    const location = new URL(dest, "https://example.invalid");
    const href = pageLoginHref(lang, location.pathname, location.search + location.hash);
    assert.equal(new URL(href, location).searchParams.get("next"), dest);
    assert.equal(new URL(pageLoginHref(lang, location.pathname, "", true), location).searchParams.get("view"), "signup");
    rememberNext(dest);
    rememberEmailNext(lang, "login", dest);
    assert.equal(afterLoginHref(lang, false, dest), dest, "original tab resumes");
    assert.equal(afterLoginHref(lang, false, callback()), dest, "email tab still has its destination");
    for (const complete of [false, true]) {
      for (const explicit of [dest, null]) {
        rememberNext(dest);
        assert.equal(afterLoginHref(lang, complete, explicit ?? callback()), dest);
        assert.equal(peekNext(), null, "a successful return must not replay on another login");
      }
    }
  }
  // Opening another login tab cannot change where a requested email returns.
  const origin = `/${lang}/words#add-sentence`;
  const other = `/${lang}/people`;
  rememberEmailNext(lang, "login", origin);
  rememberEmailNext(lang, "reset-password", board);
  rememberNext(other);
  assert.equal(afterLoginHref(lang, true, null), `/${lang}/my`, "bare password login ignores an abandoned destination");
  assert.equal(afterLoginHref(lang, false, null), profileHref(lang));
  assert.equal(afterLoginHref(lang, false, callback()), origin);
  assert.equal(callback(), other, "the callback record was consumed");
  assert.equal(afterLoginHref(lang, false, callback("reset-password")), profileHref(lang, board));
  assert.equal(callback("reset-password"), other);
  rememberEmailNext(lang, "login", null);
  assert.equal(callback(), null, "a bare email request ignores another tab's page");
  assert.equal(afterLoginHref(lang, true, other), other);
  assert.equal(peekNext(), null);
  rememberEmailNext(lang, "login", "https://example.invalid/en");
  assert.equal(callback(), null);
  rememberEmailNext(lang, "login", origin);
  const now = Date.now;
  try {
    Date.now = () => now() + 61 * 60_000;
    assert.equal(callback(), null, "old email destinations expire");
  } finally { Date.now = now; }
  for (const path of ["/login", "/reset-password", "/login/?next=foo", "/../login", "/people#access_token=test"]) {
    assert.equal(safeNext(`/${lang}${path}`), null);
  }
  assert.equal(pageLoginHref(lang, `/${lang}/login`), `/${lang}/login`);
  assert.equal(pageLoginHref(lang, `/${lang}/people`, "?q=" + "a".repeat(2050)), loginHref(lang, `/${lang}/people`));
  assert.equal(afterLoginHref(lang, false, "https://example.invalid/fa/words#add-word"), profileHref(lang));
  assert.equal(afterLoginHref(lang, true, null), `/${lang}/my`);
}
console.log("Login, public page, seller profile and Sohi returns passed in Persian and English.");
