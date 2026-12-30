import type { CSSProperties } from "react";
import type { Photo } from "@/lib/types";

type PhotoImageProps = {
  photo: Photo;
  sizes: string;
  className?: string;
  priority?: boolean;
  alt?: string;
  style?: CSSProperties;
};

function srcSet(variants: Photo["avif"]): string {
  return variants.map((variant) => `${variant.url} ${variant.width}w`).join(", ");
}

/**
 * A responsive photo whose URLs come from the runtime photo store.
 *
 * No image optimizer is involved: the browser picks one prebuilt AVIF (or the
 * WebP fallback) from the srcset. The wrapper carries the average colour and a
 * ~1 kB inline WebP so the frame never flashes empty, and the img reserves its
 * exact dimensions to keep layout shift at zero.
 */
export function PhotoImage({ photo, sizes, className, priority = false, alt, style }: PhotoImageProps) {
  const fallback = photo.webp[photo.webp.length - 1];
  return (
    <div
      className={`photo-frame${className ? ` ${className}` : ""}`}
      style={{
        backgroundColor: photo.color,
        backgroundImage: `url("${photo.lqip}")`,
        aspectRatio: `${photo.width} / ${photo.height}`,
        ...style,
      }}
    >
      <picture>
        <source type="image/avif" srcSet={srcSet(photo.avif)} sizes={sizes} />
        <source type="image/webp" srcSet={srcSet(photo.webp)} sizes={sizes} />
        <img
          src={fallback.url}
          width={photo.width}
          height={photo.height}
          alt={alt ?? photo.alt}
          loading={priority ? "eager" : "lazy"}
          decoding={priority ? "sync" : "async"}
          fetchPriority={priority ? "high" : "auto"}
        />
      </picture>
    </div>
  );
}
