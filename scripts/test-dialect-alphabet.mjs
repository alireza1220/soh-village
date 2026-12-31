// Run with node scripts/test-dialect-alphabet.mjs
import assert from "node:assert/strict";
import { compareSohi, firstLetter, PERSIAN_LETTERS } from "../src/lib/dialect-alphabet.ts";

const alphabet = "ا ب پ ت ث ج چ ح خ د ذ ر ز ژ س ش ص ض ط ظ ع غ ف ق ک گ ل م ن و ه ی".split(" ");
assert.equal(alphabet.length, 32);
assert.deepEqual(PERSIAN_LETTERS, alphabet);
assert.deepEqual(alphabet.map(firstLetter), alphabet);
for (const prefix of ["", "س", "سو"]) {
  const words = alphabet.map(letter => prefix + letter);
  assert.deepEqual([...words].reverse().sort(compareSohi), words);
}

for (const [spelling, letter] of [
  ["«آب»", "ا"], ["  ‌ِ…أبر", "ا"], ["إ", "ا"], ["ـكِتاب", "ک"], ["يک", "ی"], ["ى", "ی"],
  ["\u200f(سُه)", "س"], ["ۀ", "ه"], ["", "other"], ["‌ِ؟", "other"], ["Soh", "other"], ["۱۲۳", "other"],
]) assert.equal(firstLetter(spelling), letter, spelling);

for (const [a, b] of [["آب", "اب"], ["«سُه»", "سه"], ["مي‌روم", "میروم"], ["كِتاب", "کتاب"]]) {
  assert.equal(compareSohi(a, b), 0);
  assert.deepEqual([a, b].sort(compareSohi), [a, b]);
  assert.deepEqual([b, a].sort(compareSohi), [b, a]);
}
assert.deepEqual(["گاه", "پدر", "بار", "باد", "آب", "با"].sort(compareSohi), ["آب", "با", "باد", "بار", "پدر", "گاه"]);
for (const other of ["", "…", "Soh", "۱۲۳"]) assert.ok(compareSohi("یخ", other) < 0);
assert.ok(compareSohi("بی", "ب۱") < 0);
console.log("Persian alphabet, spelling variants, stable ties and other entries passed.");
