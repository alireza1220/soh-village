// Client helpers for pictures inside admin-written Markdown (posts and playground pages). Browser only.
import { PhotoError, processImage } from "@/lib/image-resize";
import { uploadBlob } from "@/lib/photo-upload";
import type { ImageExt } from "@/lib/listing-images";

/** One stored picture: its file name (what the text refers to) and an address the editor can show now. */
export type ImgItem = { name: string; url: string };

/** What an editor gives the Markdown field so the admin can add pictures. */
export type ImageKit = {
  items: ImgItem[];
  /** address for a name used in the text (null = unknown) */
  urlOf: (name: string) => string | null;
  upload: (file: File) => Promise<{ ok: true; item: ImgItem } | { ok: false; error: string }>;
  /** present when the page has a text in each language: does the same to the OTHER language's text */
  mirror?: (from: "fa" | "en", action: "put" | "remove", name: string, caption: string) => void;
  /** why uploading is not possible yet (for example "save once first"), or null */
  blocked: string | null;
};

export type SignFn = (ext: ImageExt) => Promise<{ ok: true; name: string; url: string } | { ok: false; error: string }>;

/** Shrinks the file in the browser (1280 px, under 600 KB, no EXIF or GPS), asks the server for a signed address and sends it. */
export async function uploadTextImage(file: File, sign: SignFn): Promise<{ ok: true; item: ImgItem } | { ok: false; error: string }> {
  let img;
  try {
    img = await processImage(file);
  } catch (e) {
    return { ok: false, error: e instanceof PhotoError ? e.code : "unreadable" };
  }
  URL.revokeObjectURL(img.previewUrl); // only the full-size copy is kept below
  const s = await sign(img.ext);
  if (!s.ok) return s;
  const err = await uploadBlob(s.url, img.full, () => {});
  if (err) return { ok: false, error: err };
  return { ok: true, item: { name: s.name, url: URL.createObjectURL(img.full) } };
}
