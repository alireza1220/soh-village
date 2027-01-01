// Run with node scripts/test-mcp-catalog.mjs. All edits and map overrides are fixtures.
import assert from "node:assert/strict";
import "./register-tsx.mjs";

const { cards, pins } = await import("../src/lib/mcp/catalog.ts");
const { personId } = await import("../src/lib/people-cards.ts");
const { sectionBySlug } = await import("../src/lib/site.ts");
const { anchorOf, codeCards } = await import("../src/lib/site-layout.ts");

const [person] = codeCards("people", sectionBySlug("people").blocks);
const [landmark] = codeCards("tourism", sectionBySlug("tourism").blocks);
const hidden = (item_key, page, also_in = []) => ({ item_key, hidden_in: [page], also_in });
const edited = {
  id: personId(person.key), section: "people", title_en: "Updated title", title_fa: "",
  text_en: "Updated story", text_fa: "", source: "New source", author_id: "private", status: "private",
};
const added = { ...edited, id: "11111111-1111-1111-1111-111111111111", title_fa: "تازه", title_en: "", source: null };
const unrelated = { ...edited, id: "22222222-2222-2222-2222-222222222222", section: "market", title_en: "private" };
const people = (placements = [], orders = []) => cards("people", [edited, added, unrelated], placements, orders);
const all = people();
assert.equal(all.length, cards("people", [], [], []).length + 1);
assert.deepEqual(all.filter(c => c.title.en === edited.title_en), [{
  title: { fa: "", en: edited.title_en }, text: { fa: "", en: edited.text_en },
  source: edited.source, path: `/people#${anchorOf(person.key)}`,
}]);
assert.ok(!all.some(c => c.title.en === person.card.title.en));
assert.ok(all.some(c => c.title.fa === added.title_fa && c.path === `/people#place-${added.id}`));
assert.doesNotMatch(JSON.stringify(all), /private/);

// A shared card may have just one visible copy. Use its actual destination, including on the home page.
const shared = [hidden(person.key, "people", ["history", "home"]), hidden("history/_places", "history")];
assert.equal(people(shared).find(c => c.title.en === edited.title_en).path, `/#${anchorOf(person.key)}`);
assert.ok(!people([...shared, hidden("home/_highlights", "home")]).some(c => c.title.en === edited.title_en));
assert.ok(!people([hidden(person.key, "people", ["../../other"])]).some(c => c.title.en === edited.title_en));
assert.ok(!people([hidden(`p:${added.id}`, "people")]).some(c => c.title.fa === added.title_fa));
const order = key => ({ list_key: `cards|${key}`, keys: [`p:${added.id}`] });
assert.deepEqual(people([hidden(person.unit.key, "people")], [order(person.unit.key)]), []);
assert.ok(!people([hidden("people/_places", "people")], [order("people/_old")]).some(c => c.title.fa === added.title_fa));
assert.throws(() => people([{ item_key: person.key, also_in: [], hidden_in: null }]));
assert.throws(() => people([shared[0], shared[0]]));
assert.throws(() => people([], [{ list_key: `cards|${person.unit.key}`, keys: null }]));

const tourism = (placements = []) => cards("tourism", [{ ...added, section: "tourism" }], placements, []);
const path = `/tourism#${anchorOf(landmark.key)}`;
assert.ok(tourism().some(c => c.path === path));
assert.ok(!tourism([hidden(landmark.unit.key, "tourism")]).some(c => c.path === path));
assert.ok(tourism().some(c => c.path === `/tourism#place-${added.id}`));

const pin = {
  id: "soh-1", name_fa: "", name_en: "Edited pin", note_fa: "یادداشت", note_en: "",
  kind: "place", cat: "landmark", lat: 33, lon: 51, hidden: false, author_id: "private", status: "private",
};
const map = pins([
  pin, { ...pin, id: added.id, name_en: "New pin" },
  { ...pin, id: "soh-2", name_en: "private", hidden: true, lat: null, lon: null },
  { ...pin, id: unrelated.id, name_en: "private", kind: "road" },
]);
assert.ok(!map.some(p => p.path === "/map#place=soh-2"));
const moved = map.filter(p => p.path === "/map#place=soh-1");
assert.equal(moved.length, 1);
assert.equal(moved[0].lat, 33);
assert.equal(moved[0].title.en, pin.name_en);
assert.ok(moved[0].text.en.includes(pin.note_fa));
assert.ok(map.some(p => p.path === `/map#place=${added.id}`));
assert.doesNotMatch(JSON.stringify(map), /private/);
for (const bad of [{ hidden: "false" }, { id: "bad" }, { lat: null }]) assert.throws(() => pins([{ ...pin, ...bad }]));
assert.throws(() => pins([pin, pin]));
console.log("MCP People, Tourism and map visibility passed");
