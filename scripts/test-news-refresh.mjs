// Run with node scripts/test-news-refresh.mjs. Simulate stale Back navigation and failed reads.
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { loadClient, renderClient } from "./client-render.mjs";

const { getNews } = await import("../src/lib/posts-server.ts");
const { homePosts } = await import("../src/components/news/news-common.tsx");
const live = loadClient("lib/use-live-posts.ts");
const { HomePostsProvider } = loadClient("components/news/home-posts.tsx", { "@/lib/use-live-posts": live });

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
const published = [
  { id: "notice", priority: "urgent", kind: "news" },
  { id: "story", priority: "featured", kind: "blog" },
  { id: "event", kind: "event", event_at: "2099-01-01T00:00:00Z" },
];
let rows = published;
let calls = 0;
globalThis.fetch = async () => {
  calls++;
  return rows ? Response.json(rows) : new Response(null, { status: 503 });
};
const stale = await getNews();
const full = homePosts(stale.posts, stale.now);
for (const block of Object.values(full)) assert.ok(block.length);
rows = null;
const failed = await getNews();
assert.equal(failed.posts, null);
rows = [];
const empty = await getNews();
assert.deepEqual(empty.posts, []);

for (const [server, browser, expected] of [
  [stale, [], []], // unpublishing the last posts must clear every block
  [stale, null, stale.posts], // a failed refresh must preserve the server result
  [empty, published, stale.posts],
  [failed, published, stale.posts],
]) {
  rows = browser;
  calls = 0;
  const initial = homePosts(server.posts ?? [], server.now);
  const home = renderClient(() => HomePostsProvider({ initial }).props.value);
  assert.deepEqual(home(), initial);
  await setImmediate();
  assert.deepEqual(home(), homePosts(expected, server.now));
  assert.equal(calls, 3, "one recent, one flagged and one upcoming-events query shared by all four blocks");
  home.unmount();

  const news = renderClient(() => live.useLivePosts(server.posts));
  assert.deepEqual(news().posts, server.posts ?? []);
  await setImmediate();
  assert.equal(news().status, "ready");
  assert.deepEqual(news().posts, expected);
  assert.equal(calls, 6, "a new mount refreshes /news even with server posts");
  news.unmount();
}
console.log("News and home refresh, deletion and fallback checks passed.");
