// Exercise the book's second read and forum session changes with in-memory data.
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { renderToStaticMarkup as html } from "react-dom/server";
import { loadClient, renderClient } from "./client-render.mjs";

const { default: Book } = await import("../src/app/[lang]/book/page.tsx");
const { default: Chapter } = await import("../src/app/[lang]/book/[id]/page.tsx");
const { BookClient } = loadClient("components/book/book-client.tsx", {
  "@/components/use-session": { useSession: () => ({ session: null }) },
  "@/lib/use-profile": { useProfile: () => ({ profile: null }) },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
const id = "aaaaaaaa-1111-2222-3333-444444444444";
const params = Promise.resolve({ lang: "en", id });
const entry = { id, chapter_no: 1, title_en: "Opening chapter" };
for (const status of [500, 200]) {
  const signals = [];
  globalThis.fetch = async (url, { signal }) => {
    signals.push(signal);
    const query = new URL(url).searchParams;
    // A successful empty lookup means the first chapter disappeared after the contents read.
    if (query.has("id")) return Response.json([], { status });
    if (query.get("select").includes("body_en")) return Response.json([{ ...entry, kind: "book", body_en: "Recovered chapter" }]);
    return Response.json([entry], { headers: { "content-range": "0-0/1" } });
  };
  const page = await Book({ params });
  assert.equal(signals.length, 2);
  assert.equal(signals[0], signals[1]);
  assert.match(html(page), /Opening chapter/);
  if (status === 200) await assert.rejects(Chapter({ params }), e => e.digest === "NEXT_HTTP_ERROR_FALLBACK;404");
  globalThis.window = Object.assign(new EventTarget(), { location: { hash: "" } });
  const draw = renderClient(() => BookClient(page.props));
  assert.match(html(draw()), /Opening chapter/);
  await setImmediate();
  assert.match(html(draw()), /Recovered chapter/);
  draw.unmount();
  delete globalThis.window;
}

const createdAt = "2026-01-01T00:00:00Z";
const thread = { id, createdAt, category: "question", title: "Test question", body: "Test", up: 1, down: 0, locked: true };
const comments = [{ id: "reply", createdAt, body: "Sample reply", up: 0, down: 1 }];
const initial = { thread, comments };
let session = { user: { id: "author" } };
const { ForumThreadView } = loadClient("components/forum/forum-thread.tsx", {
  "next/navigation": { useRouter: () => ({}) },
  "@/components/use-session": { useSession: () => ({ session }) },
  "@/lib/use-forum": {
    fetchThread: async () => thread, fetchComments: async () => comments,
    myPosts: async () => session.user.id === "author" ? { thread: true, comments: ["reply"] } : { thread: false, comments: [] },
    myVotes: async () => session.user.id === "author" ? { [id]: 1, reply: -1 } : {},
  },
});
const draw = renderClient(() => ForumThreadView({ lang: "en", id, initial }));
draw();
await setImmediate();
const signedIn = html(draw());
assert.match(signedIn, /Delete my comment/);
assert.match(signedIn, /Delete my conversation/);
assert.equal(signedIn.match(/aria-pressed="true"/g)?.length, 2);
session = null;
assert.doesNotMatch(html(draw()), /Delete my|aria-pressed="true"/);
session = { user: { id: "other" } };
assert.doesNotMatch(html(draw()), /Delete my|aria-pressed="true"/);
await setImmediate();
assert.doesNotMatch(html(draw()), /Delete my|aria-pressed="true"/);
draw.unmount();
console.log("Book contents, chapter retry and forum sign-out passed.");
