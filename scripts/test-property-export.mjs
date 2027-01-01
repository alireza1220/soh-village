// Run with node scripts/test-property-export.mjs. No app or database needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import * as jsx from "react/jsx-runtime";
import ts from "typescript";
import { prepareExport, printProgress } from "../src/components/property/export-data.ts";

const pinned = {
  id: "one", title: "باغ من", specification: "۵۰۰ متر", details: "خط اول\nLine two", lat: 33.44, lon: 51.45,
  owner: "test_owner", sharedWith: ["test_reader"], images: ["first.jpg", "second.webp"],
};
const unpinned = { ...pinned, id: "two", lat: null, lon: null, images: [] };
const rows = [pinned, unpinned];

for (const format of ["json", "geojson", "print"]) {
  assert.equal(prepareExport([], format).kind, "empty", "last property deleted in another tab");
  assert.equal(prepareExport(undefined, format).kind, "empty", "missing data cannot produce a blank export");
}
assert.equal(prepareExport([unpinned], "geojson").kind, "no-pins");
const json = prepareExport(rows, "json");
assert.equal(json.type, "application/json");
const fields = { title: pinned.title, details: pinned.details, specification: pinned.specification };
assert.deepEqual(json.data.properties, [
  { ...fields, id: "one", lat: 33.44, lon: 51.45, photoCount: 2 },
  { ...fields, id: "two", lat: null, lon: null, photoCount: 0 },
]);
const geo = prepareExport(rows, "geojson");
assert.equal(geo.type, "application/geo+json");
assert.deepEqual(geo.data, { type: "FeatureCollection", features: [{
  type: "Feature", id: "one", geometry: { type: "Point", coordinates: [51.45, 33.44] },
  properties: { ...fields, photoCount: 2 },
}] });

assert.deepEqual(prepareExport(rows, "print"), { kind: "paper", properties: rows });
assert.equal(printProgress([unpinned], {}, new Set(), "").ready, true);
const urls = { "one/first.jpg": "blob:first", "one/second.webp": "blob:second" };
const loaded = new Set(["blob:first", "blob:first", "blob:stale"]);
assert.deepEqual(printProgress(rows, urls, loaded, ""), { ready: false, done: 1, total: 2 });
loaded.add("blob:second");
assert.equal(printProgress(rows, urls, loaded, "image failed").ready, false);
assert.deepEqual(printProgress(rows, urls, loaded, ""), { ready: true, done: 2, total: 2 });
const full = Array.from({ length: 20 }, (_, id) => ({
  ...pinned, id: String(id), images: Array.from({ length: 10 }, (_, i) => `${i}.jpg`),
  title: "ب".repeat(100), specification: "x".repeat(500), details: "باغ\n".repeat(1000),
}));
const allUrls = Object.fromEntries(full.flatMap(row => row.images.map(name =>
  [`${row.id}/${name}`, `blob:${row.id}-${name}`])));
const almost = new Set(Object.values(allUrls).slice(1));
assert.deepEqual(printProgress(full, allUrls, almost, ""), { ready: false, done: 199, total: 200 });
almost.add(allUrls["0/0.jpg"]);
assert.equal(printProgress(full, allUrls, almost, "").ready, true);

// The native browser print command does not check a disabled button.
const print = readFileSync(new URL("../src/styles/property-media.css", import.meta.url), "utf8").split("@media print")[1];
assert.match(print, /\.prop-paper\[data-ready="false"\] article[^{]*\{\s*display: none/);
assert.match(print, /\.mp-page \.mp-book[^{]*\{\s*display: none/);
assert.match(print, /\.pz-dlg\[open\] > img\[src\^="blob:"\][^{]*\{\s*display: none/, "zoom portal is outside the book");
const ui = readFileSync(new URL("../src/components/property/property-export.tsx", import.meta.url), "utf8");

// Run the actual button, details and image handlers with controlled transfers.
const { outputText } = ts.transpileModule(ui, {
  fileName: "property-export.tsx",
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const state = [], downloads = [], transfers = [], revoked = [];
let cursor, effect, response, blocked = false;
const modules = {
  "react/jsx-runtime": jsx, "react-dom": { createPortal: node => node },
  react: {
    useRef: current => state[cursor++] ??= { current },
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
      return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }];
    },
    useLayoutEffect() {}, useEffect(fn) { effect = fn; },
  },
  "./export-data": { prepareExport, printProgress },
  "./property-api": { propertyCall: () => response.promise },
  "./private-photo": { readPhoto(_user, _id, _name, signal) {
    const transfer = Promise.withResolvers();
    transfers.push({ signal, ...transfer });
    return transfer.promise;
  } },
};
const api = {};
compileFunction(outputText, ["exports", "require", "document", "window", "URL"])(
  api, name => modules[name] ?? {},
  { createElement: () => ({ click() { if (blocked) throw new Error("blocked"); downloads.push(this.download); } }) },
  { setTimeout: fn => fn() },
  { createObjectURL: () => "blob:file", revokeObjectURL: url => revoked.push(url) },
);
function find(node, type) {
  if (Array.isArray(node)) return node.flatMap(child => find(child, type));
  if (!node?.props) return [];
  return node.type === type ? [node.props] : find(node.props.children, type);
}
function render() {
  cursor = 0;
  return api.PropertyExport({ userId: "one", lang: "en" });
}
const panel = render().props;
function toggle(open) {
  panel.ref.current = { open };
  panel.onToggle({ currentTarget: panel.ref.current });
}
const ok = { ok: true, data: { properties: full } };
toggle(true);
for (const index of [0, 1, 2]) {
  response = Promise.withResolvers();
  const pending = find(render(), "button")[index].onClick();
  toggle(false);
  toggle(true);
  assert.equal(find(render(), "button")[index].disabled, false, "ready for a new export after closing");
  response.resolve(ok);
  await pending;
  assert.deepEqual(downloads, []);
  assert.equal(render().props.children.at(-1), null, "a cancelled preview stays closed");
}
const leaving = find(render(), "button")[1].onClick();
panel.ref.current = null;
await leaving;
assert.deepEqual(downloads, [], "no download after navigating away");
toggle(true);
blocked = true;
await find(render(), "button")[1].onClick();
assert.equal(find(render(), "p")[0].role, "alert", "show a retryable error if the download fails");
assert.deepEqual(revoked, ["blob:file"]);
blocked = false;
await find(render(), "button")[2].onClick();
assert.deepEqual(downloads, ["soh-properties.geojson"]);
assert.equal(find(render(), "p").length, 0);

await find(render(), "button")[0].onClick();
const preview = render().props.children.at(-1);
state.length = 0;
function paper() {
  cursor = 0;
  return preview.type(preview.props);
}
const firstRender = paper();
assert.equal(firstRender.props["data-ready"], false);
assert.equal(find(firstRender, "article").length, full.length);
assert.equal(find(firstRender, "h1")[0].children, full[0].title);
const paragraphs = find(firstRender, "p").map(node => node.children);
assert.ok(paragraphs.includes(full[0].specification));
assert.ok(paragraphs.includes(full[0].details));
assert.deepEqual(find(firstRender, "bdi").at(-1).children, [pinned.lat, ", ", pinned.lon]);
const dispose = effect();
assert.equal(transfers.length, 3, "bounded image loading");
transfers[0].resolve(new Blob());
await Promise.resolve();
find(paper(), "img")[0].onError();
assert.ok(transfers.every(t => t.signal.aborted), "stop fetching after a browser decode failure");
assert.equal(paper().props["data-ready"], false);
dispose();
assert.equal(revoked.length, 3, "release both downloads and the preview photo");
console.log("Property JSON, GeoJSON, cancelled exports and complete print previews passed.");
