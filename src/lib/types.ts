import type { Locale } from "@/i18n/config";

export type ImageVariant = {
  width: number;
  height: number;
  url: string;
};

export type Photo = {
  slug: string;
  sourceFile: string;
  title: string;
  caption: string;
  alt: string;
  date: string;
  tags: string[];
  order: number;
  width: number;
  height: number;
  aspectRatio: number;
  camera: string | null;
  lens: string | null;
  focalLength: string | null;
  focalLength35mm: string | null;
  aperture: string | null;
  shutterSpeed: string | null;
  iso: string | null;
  color: string;
  lqip: string;
  locationLabel?: string | null;
  gps?: { lat: number; lon: number } | null;
  hash: string;
  sourceBytes: number;
  avif: ImageVariant[];
  webp: ImageVariant[];
  ogImage: string;
  largest: ImageVariant;
};

export type PostCover = { kind: "image"; src: string; alt: string | null } | null;

export type Post = {
  slug: string;
  locale: Locale;
  title: string;
  date: string;
  category: string;
  excerpt: string;
  readingMinutes: number;
  wordCount: number;
  featured: boolean;
  tags: string[];
  cover: PostCover;
  html: string;
  headings: Array<{ id: string; text: string; depth: number }>;
};

export type PostManifest = {
  generatedAt: string;
  posts: Post[];
};
