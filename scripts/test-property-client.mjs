// Local-only regression tests for the real session and property client helpers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(name, context, next) {
    if (name.startsWith("@/")) return next(new URL(name.slice(2) + ".ts", src).href, context);
    if (context.parentURL?.endsWith(".ts") && name.startsWith("./") && !/\.\w+$/.test(name)) return next(name + ".ts", context);
    return next(name, context);
  },
});
const { getSession, authToken, refreshSession, forgetSession } = await import("../src/lib/auth.ts");
const { propertyCall } = await import("../src/components/property/property-api.ts");
const { readPhoto } = await import("../src/components/property/private-photo.ts");
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake";
globalThis.window = new EventTarget();
const store = new Map();
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: key => store.delete(key),
} });
function login(id, expiresAt = Date.now() + 3600000) {
  localStorage.setItem("soh.session", JSON.stringify({ user: { id }, accessToken: id, refreshToken: "refresh-" + id, expiresAt }));
}
const renewed = () => Response.json({ user: { id: "one" }, access_token: "new-one", refresh_token: "new-refresh" });
for (const switched of [false, true]) {
  for (const status of [200, 401]) {
    login("one", 0);
    const response = Promise.withResolvers();
    globalThis.fetch = () => response.promise;
    const pending = refreshSession();
    assert.equal(refreshSession(), pending, "simultaneous requests share a refresh");
    if (switched) login("two");
    else forgetSession();
    response.resolve(status === 200 ? renewed() : new Response(null, { status }));
    assert.equal(await pending, null);
    assert.equal(getSession()?.user.id, switched ? "two" : undefined, "old response cannot restore or clear a later login");
  }
}
login("one", 0);
globalThis.fetch = async () => renewed();
assert.equal((await refreshSession()).accessToken, "new-one");
assert.equal(getSession().accessToken, "new-one");
for (const call of [
  () => propertyCall("one", { action: "list" }),
  () => readPhoto("one", "id", "image.jpg", new AbortController().signal),
]) {
  login("one");
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  globalThis.fetch = () => { started.resolve(); return finish.promise; };
  const pending = call();
  await started.promise;
  login("two");
  finish.resolve(Response.json({ ok: true, mine: [], shared: [] }));
  const error = await pending.then(result => result.data.error, err => err.message);
  assert.equal(error, "unauthorized");
}
globalThis.fetch = () => { throw new Error("unexpected request"); };
assert.equal(await authToken("one"), null, "a form cannot use the next account's login");
assert.equal(await authToken("two"), "two");
assert.equal((await propertyCall("one", { action: "list" })).status, 401);
let options;
globalThis.fetch = async (_url, init) => {
  options = init;
  login("two", Date.now() + 20000);
  return Response.json({ ok: true, id: "saved" });
};
assert.ok((await propertyCall("two", { action: "create" })).ok, "a successful save inside the refresh margin is still valid");
assert.equal(options.cache, "no-store");
assert.ok(options.signal instanceof AbortSignal);
login("two");
for (const action of ["create", "update", "list", "shared", "export", "claim", "username"]) {
  globalThis.fetch = async () => new Response("interrupted");
  assert.equal((await propertyCall("two", { action })).ok, false, action);
  globalThis.fetch = async () => Response.json({ ok: true });
  assert.equal((await propertyCall("two", { action })).ok, action === "update", action);
}
globalThis.fetch = async () => Response.json({ error: "store_failed" }, { status: 502 });
assert.equal((await propertyCall("two", { action: "list" })).data.error, "load_failed");
globalThis.fetch = async () => Response.json({ ok: true, property: { id: "other", images: [] } });
assert.equal((await propertyCall("two", { action: "shared", id: "chosen" })).data.error, "load_failed");
for (const action of ["unshare", "leave", "delete", "remove_image", "shared"]) {
  globalThis.fetch = async () => new Response("page not found", { status: 404 });
  assert.equal((await propertyCall("two", { action })).status, 502, "never confirm a removal from a proxy 404");
  globalThis.fetch = async () => Response.json({ error: "not_found" }, { status: 404 });
  assert.equal((await propertyCall("two", { action })).status, 404);
}
console.log("PASS sign-out, account changes, interrupted saves, reads and exports");

// The grant (or image membership) can change between a Storage request and its response.
const { readPropertyImage, uploadPropertyImage, removePropertyFiles } = await import("../src/lib/property-images.ts");
const jpeg = new Blob([readFileSync(new URL("../public/photos/opening.jpg", import.meta.url))], { type: "image/jpeg" });
for (const owner of [false, true]) {
  let present = true;
  const name = "abcdefghij.jpg";
  globalThis.fetch = async (url, options) => {
    assert.equal(options.cache, "no-store");
    if (url.includes("/storage/v1/")) {
      present = false;
      return new Response(jpeg);
    }
    const visible = owner ? url.includes("/private_properties?") : url.includes("/property_inbox?");
    return Response.json(visible && present ? [{ images: [name] }] : []);
  };
  const response = await readPropertyImage({ url: "https://mock.invalid", key: "mock" }, "user", "property", name);
  assert.equal(present, false);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
}
console.log("PASS mid-transfer share revocation and image removal");

const sb = { url: "https://mock.invalid", key: "mock" };
const row = { id: "property", images: ["abcdefghij.jpg"], revision: 0 };
for (const response of [() => new Response("interrupted"), () => Response.json({ Key: "wrong" }), () => Promise.reject(new TypeError("offline"))]) {
  const writes = [];
  globalThis.fetch = async (url, init) => {
    if (url.includes("/storage/v1/")) return response();
    if (init.method !== "GET") writes.push(init.method);
    return Response.json([row]);
  };
  const read = await readPropertyImage(sb, "user", row.id, row.images[0]);
  assert.equal(read.status, 502);
  assert.deepEqual(await read.json(), { error: "photo_unavailable" });
  const upload = await uploadPropertyImage(sb, "user", row, jpeg);
  assert.equal(upload.status, 502);
  assert.deepEqual(await upload.json(), { error: "upload_failed" });
  await removePropertyFiles(sb, ["property/abcdefghij.jpg"]);
  assert.deepEqual(writes, ["POST"], "keep the reservation and never attach an unconfirmed file");
}
const { propertyRows } = await import("../src/lib/property-server.ts");
globalThis.fetch = async () => Response.json({ message: "unexpected" });
await assert.rejects(propertyRows(sb, "property_usernames", "POST", {}), err => err.status === 502);
console.log("PASS interrupted and invalid storage responses");
