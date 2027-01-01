// Run with node scripts/test-public-posts.mjs. Only in-memory responses are used.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(name, ctx, next) {
    if (name.startsWith("@/")) name = new URL(`../src/${name.slice(2)}.ts`, import.meta.url).href;
    if (name === "next/navigation") name += ".js";
    return next(name, ctx);
  },
});
const { getPost, getNews, getContents } = await import("../src/lib/posts-server.ts");
const { fetchThread, fetchComments } = await import("../src/lib/public-forum.ts");

const id = "aaaaaaaa-1111-2222-3333-444444444444";
const calls = [];
let rows = [];
let status = 200;
globalThis.fetch = async (url, options) => {
  calls.push({ url: new URL(url), cache: options.cache });
  return Response.json(rows, { status, headers: { "content-range": `*/${rows.length}` } });
};
const missing = e => e.digest === "NEXT_HTTP_ERROR_FALLBACK;404";
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
assert.deepEqual((await getNews()).posts, []);
assert.deepEqual(await getContents(), []);
assert.equal(calls.length, 0);

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anonymous";
await assert.rejects(getPost("invalid", "news"), missing);
assert.equal(calls.length, 0);
await assert.rejects(getPost(id, "news"), missing);
rows = [{ id, kind: "blog", title_fa: "آزمایش", body_en: "Public body" }];
assert.equal((await getPost(id, "news")).bodyEn, "Public body");
assert.equal(calls.at(-1).url.searchParams.get("id"), `eq.${id}`);
await assert.rejects(getPost(id, "book"), missing);
rows = [{ id, kind: "book", chapter_no: 7 }];
assert.equal((await getPost(id, "book")).chapterNo, 7);
await assert.rejects(getPost(id, "news"), missing);
await getContents();
assert.equal(calls.at(-1).url.searchParams.get("kind"), "eq.book");
assert.doesNotMatch(calls.at(-1).url.searchParams.get("select"), /body/);

rows = [{ id, title: "A conversation", body: "An answer" }];
assert.equal((await fetchThread(id)).title, "A conversation");
assert.equal((await fetchComments(id))[0].body, "An answer");
assert.equal(calls.at(-1).url.searchParams.get("thread_id"), `eq.${id}`);
status = 404;
assert.deepEqual((await getNews()).posts, []);
assert.equal(await fetchThread(id), undefined);
status = 503;
await assert.rejects(getPost(id, "news"), /503/);
assert.equal(await fetchThread(id), null);
assert.ok(calls.every(({ url, cache }) => cache === "no-store" && /^\/rest\/v1\/public_(posts|forum_threads|forum_comments)$/.test(url.pathname)));
console.log("Public posts, chapters and forum view checks passed.");
