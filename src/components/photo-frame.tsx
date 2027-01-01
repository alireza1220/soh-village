// The one frame for uploaded and content photos: a fixed 4:3 box that always shows the WHOLE photo (object-fit: contain)
// over a soft blurred copy of the same photo filling the empty sides. Nothing is cropped, on screen or in storage.
// The blurred copy uses exactly the same address (and, for optimised photos, the same srcset), so it costs no extra download.
import Image from "next/image";
import "@/styles/photo-frame.css";

type Props = {
  src: string; alt: string;
  /** extra classes for the frame (size, border ...) */
  className?: string;
  /** small thumbnail: a lighter blur */
  small?: boolean;
  /** run the address through next/image (photos shipped with the code) */
  optimize?: boolean; sizes?: string;
  lazy?: boolean;
  onError?: () => void;
};

export function PhotoFrame({ src, alt, className, small, optimize, sizes, lazy = true, onError }: Props) {
  const cls = `pf${small ? " pf--sm" : ""}${className ? ` ${className}` : ""}`;
  const loading = lazy ? "lazy" : "eager";
  return (
    <span className={cls}>
      {optimize ? (
        <>
          <Image className="pf__bg" src={src} alt="" aria-hidden="true" fill sizes={sizes} loading={loading} draggable={false} />
          <Image className="pf__img" src={src} alt={alt} fill sizes={sizes} loading={loading} draggable={false} onError={onError} />
        </>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob or a public / signed storage image */}
          <img className="pf__bg" src={src} alt="" aria-hidden="true" loading={loading} decoding="async" draggable={false} />
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob or a public / signed storage image */}
          <img className="pf__img" src={src} alt={alt} loading={loading} decoding="async" draggable={false} onError={onError} />
        </>
      )}
    </span>
  );
}
