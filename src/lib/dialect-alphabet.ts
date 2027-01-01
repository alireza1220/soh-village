export const PERSIAN_LETTERS: readonly string[] = Array.from("ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی");
const order = new Map(PERSIAN_LETTERS.map((letter, index) => [letter, index]));

// Fold for indexing only. Decomposition puts آ, أ and إ under ا before
// removing vowel marks, half-spaces, tatweel and surrounding punctuation.
export function dictionaryKey(word: string): string {
  return word.normalize("NFKD")
    .replace(/[\p{M}\p{Cf}\p{P}\p{S}\sـ]/gu, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ةە]/g, "ه")
    .replace(/ٱ/g, "ا")
    .toLowerCase();
}

export function firstLetter(soh: string): string {
  const first = dictionaryKey(soh)[0];
  return order.has(first) ? first : "other";
}

// Apply the same alphabet at every position, independent of the browser's
// locale data. Non-Persian characters follow ی. Equal spellings stay tied.
function rank(letter: string): number {
  return order.get(letter) ?? order.size + letter.charCodeAt(0);
}

export function compareSohi(a: string, b: string): number {
  const left = dictionaryKey(a), right = dictionaryKey(b);
  if (!left || !right) return Number(!left) - Number(!right);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) return rank(left[i]) - rank(right[i]);
  }
  return left.length - right.length;
}
