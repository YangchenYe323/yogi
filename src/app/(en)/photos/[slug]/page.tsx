import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedPhotoDetail } from "@/lib/photo-store";
import { photoMetadataForPhoto } from "@/lib/seo";
import { PhotoView } from "@/views/photo-view";

export const dynamic = "force-dynamic";

type PhotoPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PhotoPageProps): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getPublishedPhotoDetail(slug);
  return detail ? photoMetadataForPhoto(detail.photo) : {};
}

export default async function PhotoPage({ params }: PhotoPageProps) {
  const { slug } = await params;
  const detail = await getPublishedPhotoDetail(slug);
  if (!detail) notFound();
  return <PhotoView locale="en" {...detail} />;
}
