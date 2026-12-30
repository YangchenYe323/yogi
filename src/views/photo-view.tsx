import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight } from "@/components/icons";
import { PhotoImage } from "@/components/photo-image";
import { getDictionary, localizePath, type Locale } from "@/i18n";
import { formatDate, formatNumber, padNumber } from "@/lib/format";
import { photoPlaceText } from "@/lib/photo-location";
import type { Photo } from "@/lib/types";

type PhotoViewProps = {
  locale: Locale;
  photo: Photo;
  index: number;
  total: number;
  previous: Photo | null;
  next: Photo | null;
};

export function PhotoView({ locale, photo, index, total, previous, next }: PhotoViewProps) {
  const dict = getDictionary(locale);
  const photosHref = localizePath(locale, "/photos/");

  const details: Array<[string, string | null]> = [
    [dict.photoDetail.camera, photo.camera],
    [dict.photoDetail.lens, photo.lens],
    [
      dict.photoDetail.focalLength,
      photo.focalLength
        ? photo.focalLength35mm
          ? dict.photoDetail.focalLengthEquiv(photo.focalLength, photo.focalLength35mm)
          : photo.focalLength
        : null,
    ],
    [dict.photoDetail.aperture, photo.aperture],
    [dict.photoDetail.shutter, photo.shutterSpeed],
    [dict.photoDetail.iso, photo.iso],
    [dict.photoDetail.captured, formatDate(photo.date, locale)],
    [
      dict.photoDetail.original,
      `${formatNumber(photo.width, locale)} × ${formatNumber(photo.height, locale)} px`,
    ],
  ];

  const largeLabelId = "large-view-description";
  const gps = photo.gps ?? null;
  const placeText = photoPlaceText(photo);
  const placeHref = gps
    ? `https://www.openstreetmap.org/?mlat=${gps.lat}&mlon=${gps.lon}#map=14/${gps.lat}/${gps.lon}`
    : null;
  const accessiblePhotoLabel = placeText ?? photo.caption ?? photo.title;
  const previousLabel = previous ? photoPlaceText(previous) ?? previous.title : null;
  const nextLabel = next ? photoPlaceText(next) ?? next.title : null;

  return (
    <>
      <div className="container photo-detail-top">
        <Link className="back-link" href={photosHref}>
          <ArrowLeft size={14} />
          <span>{dict.photoDetail.all}</span>
        </Link>
        <span className="photo-detail-counter" aria-hidden="true">
          {padNumber(index + 1)} / {padNumber(total)}
        </span>
      </div>

      <article className="container photo-detail">
        <div className="photo-detail-stage">
          <figure className="photo-detail-figure">
            <a
              className="photo-hover photo-detail-link"
              href={photo.largest.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`${dict.photoDetail.openLarge} — ${accessiblePhotoLabel} (${dict.common.opensNewTab})`}
            >
              <PhotoImage
                photo={photo}
                sizes="(min-width: 1500px) 1000px, (min-width: 940px) 66vw, 100vw"
                priority
              />
            </a>
          </figure>
        </div>

        <aside className="photo-detail-aside">
          <p className="detail-eyebrow">{dict.photoDetail.frameLabel(index + 1)}</p>
          <h1 className={placeText ? "photo-detail-place" : "sr-only"}>
            {placeText ? (
              placeHref ? (
                <a href={placeHref} target="_blank" rel="noreferrer">
                  {placeText}
                </a>
              ) : (
                placeText
              )
            ) : (
              photo.title
            )}
          </h1>
          {photo.caption ? <p className="photo-detail-caption">{photo.caption}</p> : null}

          <a
            className="detail-large-link"
            href={photo.largest.url}
            target="_blank"
            rel="noreferrer"
            aria-describedby={largeLabelId}
          >
            <span>{dict.photoDetail.openLarge}</span>
            <ArrowUpRight size={16} />
          </a>
          <p id={largeLabelId} className="photo-detail-hint">
            {dict.photoDetail.hint(photo.largest.width)}
          </p>

          <dl className="exif-list">
            {details
              .filter((entry): entry is [string, string] => Boolean(entry[1]))
              .map(([label, value]) => (
                <div className="exif-row" key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>

          {photo.tags.length > 0 ? (
            <ul className="photo-detail-tags" aria-label={dict.photoDetail.tagsLabel}>
              {photo.tags.map((tag) => (
                <li className="tag-pill" key={tag}>
                  {dict.tags[tag] ?? tag}
                </li>
              ))}
            </ul>
          ) : null}
        </aside>
      </article>

      <nav className="container photo-detail-nav" aria-label={dict.photoDetail.more}>
        {previous ? (
          <Link className="detail-nav-link detail-nav-link--prev" href={localizePath(locale, `/photos/${previous.slug}/`)}>
            <span className="detail-nav-label">
              <ArrowLeft size={13} />
              <span>{dict.photoDetail.previous}</span>
            </span>
            <span className="detail-nav-title">{previousLabel}</span>
          </Link>
        ) : (
          <div className="detail-nav-empty" aria-hidden="true" />
        )}
        {next ? (
          <Link className="detail-nav-link detail-nav-link--next" href={localizePath(locale, `/photos/${next.slug}/`)}>
            <span className="detail-nav-label">
              <span>{dict.photoDetail.next}</span>
              <ArrowRight size={13} />
            </span>
            <span className="detail-nav-title">{nextLabel}</span>
          </Link>
        ) : null}
      </nav>
    </>
  );
}
