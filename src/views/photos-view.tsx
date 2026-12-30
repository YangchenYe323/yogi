import { PhotoExplorer } from "@/components/photo-explorer";
import { PhotoLicense } from "@/components/photo-license";
import { getDictionary } from "@/i18n";
import type { Photo } from "@/lib/types";

export function PhotosView({ photos }: { photos: Photo[] }) {
  const dict = getDictionary("en");

  return (
    <div className="photos-page">
      <div className="container">
        {/* The photographs are the page. The heading stays available to assistive tech and search. */}
        <h1 className="sr-only">{dict.meta.photosTitle}</h1>
        <PhotoExplorer photos={photos} />
        <PhotoLicense />
      </div>
    </div>
  );
}
