// Images inside admin-written Markdown (posts and playground pages). Pure TypeScript, used by the browser and the server.
// The text refers to an uploaded file as ![caption](img:<name>) where <name> is "<id>.<webp|jpg>" (IMAGE_NAME_RE).
// Nothing else is allowed as an image source: the renderer shows only names that pass the check and that the page can resolve.
import { IMAGE_NAME_RE, isImageName } from "@/lib/listing-images";

export const IMG_SCHEME = "img:";
export const CAPTION_MAX = 2000;

/** A caption that is safe between the brackets: one line, no brackets, no angle brackets, at most CAPTION_MAX characters. */
export const cleanCaption = (v: string): string =>
  v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[[\]<>]/g, "").replace(/\s+/g, " ").trim().slice(0, CAPTION_MAX);

/** The Markdown line for one image. */
export const imageMarkdown = (caption: string, name: string): string => `![${cleanCaption(caption)}](${IMG_SCHEME}${name})`;

/** Names of the stored images a text refers to (valid names only, each once). */
export function imageNamesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/!\[[^\]]*\]\(img:([^)\s]+)\)/g)) if (isImageName(m[1])) out.add(m[1]);
  return [...out];
}

/** "img:abc.webp" -> "abc.webp"; anything else (outside URLs, bad names) -> null. */
export function nameFromSrc(src: unknown): string | null {
  if (typeof src !== "string" || !src.startsWith(IMG_SCHEME)) return null;
  const n = src.slice(IMG_SCHEME.length);
  return IMAGE_NAME_RE.test(n) ? n : null;
}

/** The text without one image's line(s); every other image and all other text stay. */
export function removeImageFrom(text: string, name: string): string {
  const esc = name.replace(/[.]/g, "\\.");
  return text.replace(new RegExp(`!\\[[^\\]]*\\]\\(img:${esc}\\)`, "g"), "").replace(/\n{3,}/g, "\n\n").trim();
}
/** The text with one image added as its own paragraph at the end (unchanged when it is already there or would pass max). */
export function appendImage(text: string, caption: string, name: string, max: number): string {
  if (imageNamesIn(text).includes(name)) return text;
  const next = `${text.trimEnd()}${text.trim() ? "\n\n" : ""}${imageMarkdown(caption, name)}`;
  return next.length > max ? text : next;
}

/** The part of the HTML tree (hast) that the grouping below reads. */
export type MdNode = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: MdNode[] };

const blank = (n: MdNode) => n.type === "text" && !n.value?.trim();
/** The pictures of a paragraph that holds nothing else, or null. */
function onlyImages(n: MdNode): MdNode[] | null {
  if (n.tagName !== "p") return null;
  const rest = (n.children ?? []).filter((c) => !blank(c) && c.tagName !== "br");
  return rest.length && rest.every((c) => c.tagName === "img") ? rest : null;
}

/**
 * Markdown plugin: two or more pictures in a row (with no words between them) become one <div> holding them, shown as a slider.
 * Only whole top-level paragraphs are joined, so lists, quotes and pictures next to words stay as they are.
 * A <div> cannot come from the text itself (raw HTML is dropped).
 */
export const rehypeImageSlides = () => (tree: MdNode) => {
  const out: MdNode[] = [];
  let run: MdNode[] = [], imgs: MdNode[] = [];
  const flush = () => {
    if (imgs.length > 1) out.push({ type: "element", tagName: "div", properties: {}, children: imgs });
    else out.push(...run);
    run = []; imgs = [];
  };
  for (const n of tree.children ?? []) {
    const found = onlyImages(n);
    if (found) { run.push(n); imgs.push(...found); }
    else if (imgs.length && blank(n)) run.push(n);
    else { flush(); out.push(n); }
  }
  flush();
  tree.children = out;
};
