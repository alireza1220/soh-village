// Checks the one-language fallback of posts and the text direction rule. Run: node scripts/test-text.mjs
import { register } from "node:module";
const root = new URL("../src/", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s.startsWith("@/")) return next(${JSON.stringify(root)} + s.slice(2) + ".ts", c);
  if (s.startsWith("./") && !/\\.[a-z]+$/.test(s) && c.parentURL.endsWith(".ts")) return next(s + ".ts", c);
  return next(s, c);
}`));
const { postText } = await import("../src/lib/posts.ts");
const { mainLang } = await import("../src/lib/forum.ts");
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) pass++; else { fail++; console.log("  FAIL " + name + " -- " + JSON.stringify(got)); } };
const post = (bodyFa, bodyEn) => ({ titleFa: "ت", titleEn: "", bodyFa, bodyEn, placeFa: null, placeEn: null });
const P = "![c](img:abcdefghijkl.webp)", Q = "![d](img:mnopqrstuvwx.webp)";
let t = postText(post("متن فارسی", P), "en");
check("a lone photo in English never hides the Persian words", t.body.includes("متن فارسی") && t.body.includes(P) && t.bodyLang === "fa" && t.fellBack, t);
t = postText(post(P, "English words"), "fa");
check("a lone photo in Persian never hides the English words", t.body.includes("English words") && t.body.includes(P) && t.bodyLang === "en", t);
t = postText(post(`متن\n\n${P}\n\n${Q}`, "Translated later"), "en");
check("photos added before the translation appear with it", t.body === `Translated later\n\n${P}\n\n${Q}` && t.bodyLang === "en", t);
t = postText(post(`متن\n\n${P}`, `Words\n\n${Q}`), "en");
check("a language with its own pictures keeps exactly its own", t.body === `Words\n\n${Q}`, t);
t = postText(post(P, ""), "en");
check("a photo-only post shows its photo in both languages", t.body === P, t);
t = postText(post("", ""), "en");
check("an empty post stays empty", t.body === "", t);
check("English with one Persian word stays left-to-right", mainLang("The Nakhl (نخل) ceremony is held every year.") === "en", null);
check("Persian with an English name stays right-to-left", mainLang("این روستا در گوگل با نام Soh دیده می‌شود.") === "fa", null);
check("a long link address does not flip a Persian caption", mainLang("عکس از قلعه. [منبع](https://fa.wikipedia.org/wiki/%D8%B3%D9%87_(%D8%A7%D8%B5%D9%81%D9%87%D8%A7%D9%86)) https://www.soh-village.site/fa/tourism") === "fa", null);
console.log(`=== ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
