import type { Metadata } from "next";
import { photosMetadata } from "@/lib/seo";
import { getPublishedPhotos } from "@/lib/photo-store";
import { PhotosView } from "@/views/photos-view";

export const metadata: Metadata = photosMetadata();

export const dynamic = "force-dynamic";

export default async function PhotosPage() {
  const photos = await getPublishedPhotos();
  return <PhotosView photos={photos} />;
}
