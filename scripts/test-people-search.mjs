// Run with node scripts/test-people-search.mjs. No server or database.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/")) return next(new URL("../src/" + spec.slice(2) + ".ts", import.meta.url).href, ctx);
    if (ctx.parentURL?.endsWith(".ts") && spec.startsWith("./") && !spec.endsWith(".ts")) return next(spec + ".ts", ctx);
    return next(spec, ctx);
  },
});
const { buildIndex, search } = await import("../src/lib/search-index.ts");
const { personId } = await import("../src/lib/people-cards.ts");
const { cardBlocks, cardPhotoAllowed } = await import("../src/lib/site-layout.ts");
const { readSitePlaces } = await import("../src/lib/site-places.ts");
const { sections } = await import("../src/lib/site.ts");

const key = "people/seyed-ali-safavi-sohi";
const path = "people#card-people-seyed-ali-safavi-sohi";
const edited = {
  id: personId(key), section: "people", titleFa: "نام ویرایش‌شده", titleEn: "Editedname",
  textFa: "زندگینامه", textEn: "**Updatedstory**", source: "Newsource",
};
assert.ok(edited.id);
const added = { ...edited, id: "23f88a8d-3acc-4d72-bdf6-eeed47500748", titleFa: "تازه‌وارد", titleEn: "", textFa: "توضیحات", textEn: "", source: null };
const places = [edited, added];
const index = (layout, rows = places) => buildIndex(undefined, undefined, layout, rows);
const paths = (idx, query, lang = "en") => search(idx, query, lang).sections.map(({ entry }) => entry.path);
const hidden = (item, alsoIn = []) => ({ placements: { [item]: { hiddenIn: ["people"], alsoIn } }, orders: {} });

const original = buildIndex();
assert.ok(paths(original, "Seyed Ali Safavi Sohi").includes(path));
const saved = index();
assert.notEqual(original, saved);
assert.equal(index(), saved);
assert.deepEqual(paths(saved, "Editedname"), [path]);
assert.deepEqual(paths(saved, "نام ویرایش‌شده", "fa"), [path]);
assert.deepEqual(paths(saved, "Updatedstory"), [path]);
assert.deepEqual(paths(saved, "Newsource"), [path]);
assert.equal(saved.entries.filter((e) => e.path === path).length, 1);
for (const old of ["Seyed Ali Safavi Sohi", "سید علی صفوی سهی", "shrapnel", "Khabar Foori"]) {
  assert.ok(!paths(saved, old).includes(path));
}
assert.deepEqual(paths(index(hidden(key)), "Editedname"), []);
assert.deepEqual(paths(index(hidden(key, ["tourism"])), "Editedname"), ["tourism#card-people-seyed-ali-safavi-sohi"]);
const block = cardBlocks(sections)[key];
assert.deepEqual(paths(index(hidden(block)), "Editedname"), []);
const shared = hidden(key, ["history", "home"]);
shared.placements["history/_places"] = { hiddenIn: ["history"], alsoIn: [] };
assert.deepEqual(paths(index(shared), "Editedname"), ["#card-people-seyed-ali-safavi-sohi"]);
const nowhere = { ...shared, placements: { ...shared.placements, "home/_highlights": { hiddenIn: ["home"], alsoIn: [] } } };
assert.deepEqual(paths(index(nowhere), "Editedname"), []);
assert.equal(cardPhotoAllowed(nowhere, key, "people", "tourism", block), false);
const moved = { ...shared, orders: { "cards|history/_group": [key] } };
assert.deepEqual(paths(index(moved), "Editedname"), ["history#card-people-seyed-ali-safavi-sohi"]);

const newKey = "p:" + added.id;
assert.deepEqual(paths(saved, added.titleFa), ["people#place-" + added.id]);
assert.deepEqual(paths(index(hidden(newKey, ["home"])), added.titleFa), ["#place-" + added.id]);
assert.deepEqual(paths(index(hidden("people/_places")), added.titleFa), []);
assert.deepEqual(paths(index({ ...hidden(block), orders: { ["cards|" + block]: [newKey] } }), added.titleFa), []);
assert.deepEqual(paths(index(undefined, [{ ...edited, section: "history" }]), "Editedname"), []);
assert.ok(paths(index(undefined, []), "Seyed Ali Safavi Sohi").includes(path));
assert.ok(paths(saved, "The caravan road").includes("history"));
const rows = await readSitePlaces(async query => {
  const params = new URLSearchParams(query.split("?")[1]);
  assert.equal(params.get("order"), "created_at.asc,id.asc");
  const offset = Number(params.get("offset"));
  assert.ok([0, 1000].includes(offset));
  const data = offset ? [{ id: edited.id, title_en: "Lastperson", section: "people" }] :
    Array.from({ length: 1000 }, (_, i) => ({ id: String(i), section: "history" }));
  return Response.json(data, { headers: { "Content-Range": offset ? "1000-1000/1001" : "0-999/1001" } });
});
assert.equal(rows.length, 1001);
assert.deepEqual(paths(index(undefined, rows), "Lastperson"), [path]);
console.log("People search passed");
