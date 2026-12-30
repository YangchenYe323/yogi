import Link from "next/link";
import { localizePath, type Locale } from "@/i18n";
import { formatShortDate } from "@/lib/format";
import { photoPlaceText } from "@/lib/photo-location";
import type { Photo } from "@/lib/types";
import { PhotoImage } from "./photo-image";

type PhotoCardProps = {
  photo: Photo;
  locale: Locale;
  sizes?: string;
  priority?: boolean;
  headingLevel?: 2 | 3;
};

export function PhotoCard({
  photo,
  locale,
  sizes = "(min-width: 1000px) 55vw, 100vw",
  priority = false,
  headingLevel = 3,
}: PhotoCardProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const href = localizePath(locale, `/photos/${photo.slug}/`);
  const placeText = photoPlaceText(photo);

  return (
    <article className="photo-card" data-photo-card={photo.slug}>
      <Link href={href} className="photo-hover photo-card-link">
        <PhotoImage photo={photo} sizes={sizes} priority={priority} />
      </Link>
      <div className="photo-card-meta">
        <div className="photo-card-text">
          <Heading className={placeText ? "photo-card-title" : "sr-only"}>
            <Link href={href}>{placeText ?? photo.title}</Link>
          </Heading>
          <p className="photo-card-caption">{photo.caption}</p>
        </div>
        <time className="photo-card-date" dateTime={photo.date}>
          {formatShortDate(photo.date, locale)}
        </time>
      </div>
    </article>
  );
}
