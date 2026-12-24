import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import { IMG_SCHEME, nameFromSrc, rehypeImageSlides, type MdNode } from "@/lib/md-images";
import { MdSlides } from "./md-slides";
import { PhotoFrame } from "./photo-frame";
import { PhotoZoom } from "./photo-zoom";
import "@/styles/markdown.css";

// Safe Markdown for admin-written posts. react-markdown builds React elements (no innerHTML): raw HTML in the text is dropped
// (skipHtml), only the elements below are allowed (no tables, no iframes; images only as ![caption](img:name) from the page's own
// storage folder, and only when the caller passes `images`), link addresses go through the default
// URL sanitiser (http, https, mailto, tel only) and every link opens in a new tab with rel noopener / nofollow / ugc.
// h1 is shown as h2 and so on, because the page already has its own h1.
const ALLOWED = ["p", "br", "strong", "em", "del", "a", "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "code", "pre", "hr"];

const components: Components = {
  h1: ({ children }) => <h2>{children}</h2>,
  h2: ({ children }) => <h2>{children}</h2>,
  h3: ({ children }) => <h3>{children}</h3>,
  h4: ({ children }) => <h4>{children}</h4>,
  h5: ({ children }) => <h4>{children}</h4>,
  h6: ({ children }) => <h4>{children}</h4>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc">
      {children}
    </a>
  ),
};

/** Only "img:<name>" is let through for images; every other address goes through the default sanitiser. */
const urlTransform = (url: string, key: string) => (key === "src" && url.startsWith(IMG_SCHEME) ? url : defaultUrlTransform(url));

/** One stored image with its caption; several in a row (grouped by rehypeImageSlides) become a slider. */
function imageComponents(images: (name: string) => string | null, lang: "fa" | "en"): Components {
  return {
    ...components,
    div: ({ node }) => {
      const items = ((node?.children ?? []) as MdNode[]).flatMap((c) => {
        const name = nameFromSrc(c.properties?.src);
        const url = name ? images(name) : null;
        return url ? [{ url, cap: typeof c.properties?.alt === "string" ? c.properties.alt : "" }] : [];
      });
      return items.length ? <MdSlides lang={lang} items={items} /> : null;
    },
    img: ({ src, alt }) => {
      const name = nameFromSrc(src);
      const url = name ? images(name) : null;
      if (!url) return null;
      const cap = typeof alt === "string" ? alt : "";
      return (
        <span className="md-fig">
          <PhotoZoom lang={lang} src={url} alt={cap}><PhotoFrame src={url} alt={cap} /></PhotoZoom>
          {cap && <span className="md-cap">{cap}</span>}
        </span>
      );
    },
  };
}

/**
 * `lang` is the language of the TEXT (sets direction); pass the language the text is actually written in.
 * `images`: how to turn a stored image name into an address (null = unknown / not shown). Without it no image is rendered.
 */
export function Markdown({ text, lang, className, images }: { text: string; lang: "fa" | "en"; className?: string; images?: (name: string) => string | null }) {
  return (
    <div className={`md${className ? ` ${className}` : ""}`} lang={lang} dir={lang === "fa" ? "rtl" : "ltr"}>
      <ReactMarkdown skipHtml allowedElements={images ? [...ALLOWED, "img", "div"] : ALLOWED} rehypePlugins={images ? [rehypeImageSlides] : []} unwrapDisallowed components={images ? imageComponents(images, lang) : components} urlTransform={urlTransform}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
