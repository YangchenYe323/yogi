import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  photoJobs,
  photoTags,
  photos,
  tags,
  type PhotoJobRow,
  type PhotoRow,
} from "@/db/schema";
import { publicUrl } from "./r2";
import type { Photo } from "./types";

type TagRef = { id: string; name: string };
type DerivativeVariant = { width: number; height: number; key: string };
type ParsedDerivatives = {
  avif: DerivativeVariant[];
  webp: DerivativeVariant[];
  og: DerivativeVariant | null;
  hash: string;
};

function parseVariant(value: unknown): DerivativeVariant | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  const width = Number(candidate.width);
  const height = Number(candidate.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || typeof candidate.key !== "string") {
    return null;
  }
  return { width, height, key: candidate.key };
}

function parseDerivatives(value: Record<string, unknown> | null | undefined): ParsedDerivatives {
  const source = value ?? {};
  const list = (input: unknown): DerivativeVariant[] =>
    Array.isArray(input)
      ? input.map(parseVariant).filter((variant): variant is DerivativeVariant => variant !== null)
      : [];
  return {
    avif: list(source.avif),
    webp: list(source.webp),
    og: parseVariant(source.og),
    hash: typeof source.hash === "string" ? source.hash : "",
  };
}

function optionalNumber(value: string | number | null): number | null {
  if (value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatShutter(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds >= 1) return `${Number(seconds.toFixed(1))} s`;
  return `1/${Math.round(1 / seconds)} s`;
}

function publicVariant(variant: DerivativeVariant) {
  return {
    width: variant.width,
    height: variant.height,
    url: publicUrl(variant.key),
  };
}

async function tagsByPhoto(photoIds: string[]): Promise<Map<string, TagRef[]>> {
  const result = new Map<string, TagRef[]>();
  if (photoIds.length === 0) return result;
  const rows = await getDb()
    .select({ photoId: photoTags.photoId, id: tags.id, name: tags.name })
    .from(photoTags)
    .innerJoin(tags, eq(tags.id, photoTags.tagId))
    .where(inArray(photoTags.photoId, photoIds));
  for (const row of rows) {
    const list = result.get(row.photoId) ?? [];
    list.push({ id: row.id, name: row.name });
    result.set(row.photoId, list);
  }
  for (const list of result.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  }
  return result;
}

function mapPhoto(row: PhotoRow, tagRefs: TagRef[], index: number): Photo {
  const derivatives = parseDerivatives(row.derivatives);
  const focalLength = optionalNumber(row.focalLengthMm);
  const aperture = optionalNumber(row.aperture);
  const largestVariant = derivatives.avif.at(-1) ?? derivatives.webp.at(-1);

  return {
    slug: row.slug,
    sourceFile: row.originalFilename,
    title: row.title,
    caption: row.caption,
    alt: row.altText || row.caption || row.title,
    date: row.takenOn ?? row.createdAt.toISOString().slice(0, 10),
    tags: tagRefs.map((tag) => tag.name),
    order: index + 1,
    width: row.width ?? 0,
    height: row.height ?? 0,
    aspectRatio:
      row.width && row.height && row.width > 0 && row.height > 0
        ? Number((row.width / row.height).toFixed(4))
        : 1.5,
    camera: row.camera,
    lens: row.lens,
    focalLength: focalLength !== null ? `${Number(focalLength.toFixed(focalLength % 1 ? 1 : 0))} mm` : null,
    focalLength35mm: row.focalLength35mm !== null ? `${row.focalLength35mm} mm` : null,
    aperture: aperture !== null ? `f/${Number(aperture.toFixed(1))}` : null,
    shutterSpeed: formatShutter(row.exposureTimeSeconds),
    iso: row.iso !== null ? `ISO ${row.iso}` : null,
    color: row.dominantColor ?? "#d9e6e4",
    lqip: row.lqip ?? "",
    locationLabel: row.locationLabel,
    gps: row.gpsLat !== null && row.gpsLon !== null ? { lat: row.gpsLat, lon: row.gpsLon } : null,
    hash: derivatives.hash,
    sourceBytes: row.originalBytes ?? 0,
    avif: derivatives.avif.map(publicVariant),
    webp: derivatives.webp.map(publicVariant),
    ogImage: derivatives.og ? publicUrl(derivatives.og.key) : "",
    largest: largestVariant
      ? publicVariant(largestVariant)
      : { width: row.width ?? 1, height: row.height ?? 1, url: "" },
  };
}

export async function getPublishedPhotos(): Promise<Photo[]> {
  const rows = await getDb()
    .select()
    .from(photos)
    .where(and(eq(photos.isPublic, true), eq(photos.isHidden, false)))
    .orderBy(sql`${photos.takenOn} desc nulls last`, desc(photos.createdAt));
  const tagMap = await tagsByPhoto(rows.map((row) => row.id));
  return rows.map((row, index) => mapPhoto(row, tagMap.get(row.id) ?? [], index));
}

export type PhotoDetail = {
  photo: Photo;
  index: number;
  total: number;
  previous: Photo | null;
  next: Photo | null;
};

export async function getPublishedPhotoDetail(slug: string): Promise<PhotoDetail | null> {
  const all = await getPublishedPhotos();
  const index = all.findIndex((photo) => photo.slug === slug);
  if (index === -1) return null;
  return {
    photo: all[index],
    index,
    total: all.length,
    previous: index > 0 ? all[index - 1] : null,
    next: index < all.length - 1 ? all[index + 1] : null,
  };
}

export type AdminPhoto = {
  id: string;
  slug: string;
  title: string;
  caption: string;
  altText: string | null;
  locationLabel: string | null;
  tags: string[];
  tagIds: string[];
  isPublic: boolean;
  isHidden: boolean;
  createdAt: string;
  takenOn: string | null;
  originalFilename: string;
  originalBytes: number | null;
  renderBytes: number | null;
  camera: string | null;
  lens: string | null;
  width: number | null;
  height: number | null;
  previewUrl: string | null;
  previewOgUrl: string | null;
  job: {
    status: string;
    resources: string[];
    error: string | null;
    attempts: number;
    maxAttempts: number;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  } | null;
};

function mapAdminJob(job: PhotoJobRow) {
  return {
    status: job.status,
    resources: job.resources,
    error: job.error,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    startedAt: job.startedAt?.toISOString() ?? null,
    completedAt: job.completedAt?.toISOString() ?? null,
    createdAt: job.createdAt.toISOString(),
  };
}

export async function getAdminPhotos(): Promise<AdminPhoto[]> {
  const rows = await getDb().select().from(photos).orderBy(desc(photos.createdAt));
  const tagMap = await tagsByPhoto(rows.map((row) => row.id));
  const jobs = await getDb()
    .select()
    .from(photoJobs)
    .orderBy(desc(photoJobs.createdAt), desc(photoJobs.id));
  const latestJob = new Map<string, PhotoJobRow>();
  for (const job of jobs) {
    if (!latestJob.has(job.photoId)) latestJob.set(job.photoId, job);
  }

  return rows.map((row) => {
    const derivatives = parseDerivatives(row.derivatives);
    const previewVariant =
      [...derivatives.webp].reverse().find((variant) => variant.width <= 960) ??
      derivatives.webp[0] ??
      derivatives.avif[0] ??
      null;
    const tagRefs = tagMap.get(row.id) ?? [];
    const job = latestJob.get(row.id);
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      caption: row.caption,
      altText: row.altText,
      locationLabel: row.locationLabel,
      tags: tagRefs.map((tag) => tag.name),
      tagIds: tagRefs.map((tag) => tag.id),
      isPublic: row.isPublic,
      isHidden: row.isHidden,
      createdAt: row.createdAt.toISOString(),
      takenOn: row.takenOn,
      originalFilename: row.originalFilename,
      originalBytes: row.originalBytes,
      renderBytes: row.renderBytes,
      camera: row.camera,
      lens: row.lens,
      width: row.width,
      height: row.height,
      previewUrl: previewVariant ? publicUrl(previewVariant.key) : null,
      previewOgUrl: derivatives.og ? publicUrl(derivatives.og.key) : null,
      job: job ? mapAdminJob(job) : null,
    };
  });
}

export async function findPhotoIdByOriginalKey(
  originalKey: string,
): Promise<{ id: string; slug: string } | null> {
  const rows = await getDb()
    .select({ id: photos.id, slug: photos.slug })
    .from(photos)
    .where(eq(photos.originalKey, originalKey))
    .limit(1);
  return rows[0] ?? null;
}
