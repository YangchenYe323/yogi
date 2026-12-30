import { eq, inArray } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { photoJobs, photoTags, photos, tags } from "@/db/schema";
import { isAdmin, unauthorized } from "@/lib/admin-auth";
import { triggerJobProcessing } from "@/lib/modal-trigger";
import { findPhotoIdByOriginalKey, getAdminPhotos } from "@/lib/photo-store";
import { headPrivateObject } from "@/lib/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
}

export async function GET(request: NextRequest) {
  if (!isAdmin(request)) return unauthorized();
  try {
    return NextResponse.json({ photos: await getAdminPhotos() });
  } catch (error) {
    console.error("Admin photos query failed", error);
    return NextResponse.json({ error: "Could not load photos" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isAdmin(request)) return unauthorized();
  const body = await request.json().catch(() => null);
  const originalKey = typeof body?.originalKey === "string" ? body.originalKey : "";
  const renderKey = typeof body?.renderKey === "string" ? body.renderKey : "";
  const originalFilename =
    typeof body?.originalFilename === "string"
      ? body.originalFilename
      : (originalKey.split("/").pop() ?? "");
  const renderFilename =
    typeof body?.renderFilename === "string"
      ? body.renderFilename
      : (renderKey.split("/").pop() ?? "");
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const caption = typeof body?.caption === "string" ? body.caption.trim() : "";
  const locationLabel = typeof body?.locationLabel === "string" ? body.locationLabel.trim() : "";
  const tagIds: string[] = Array.isArray(body?.tagIds)
    ? [
        ...new Set<string>(
          body.tagIds
            .map((tagId: unknown) => (typeof tagId === "string" ? tagId.trim() : ""))
            .filter((tagId: string) => tagId.length > 0),
        ),
      ]
    : [];

  const originalMatch = /^originals\/incoming\/([0-9a-f-]{36})\/([A-Za-z0-9._-]+)$/.exec(originalKey);
  const renderMatch = /^renders\/incoming\/([0-9a-f-]{36})\/([A-Za-z0-9._-]+)$/.exec(renderKey);
  if (!originalMatch || !renderMatch || originalMatch[1] !== renderMatch[1]) {
    return NextResponse.json(
      { error: "Original and rendered keys must come from the same signed upload" },
      { status: 400 },
    );
  }
  if (!/\.raf$/i.test(originalFilename)) {
    return NextResponse.json({ error: "Original filename must end in .RAF" }, { status: 400 });
  }
  if (!/\.jpe?g$/i.test(renderFilename)) {
    return NextResponse.json(
      { error: "Rendered filename must end in .jpg or .jpeg" },
      { status: 400 },
    );
  }
  if (!title) return NextResponse.json({ error: "Title is required" }, { status: 400 });
  if (caption.length > 5000) return NextResponse.json({ error: "Caption is too long" }, { status: 400 });
  if (tagIds.length > 50) return NextResponse.json({ error: "Too many tags" }, { status: 400 });
  if (tagIds.some((tagId) => !UUID_RE.test(tagId))) {
    return NextResponse.json({ error: "Invalid tag selection" }, { status: 400 });
  }
  if (locationLabel.length > 200) {
    return NextResponse.json({ error: "Location label is too long" }, { status: 400 });
  }

  try {
    const [originalHead, renderHead] = await Promise.all([
      headPrivateObject(originalKey),
      headPrivateObject(renderKey),
    ]);
    if (!originalHead || !renderHead) {
      return NextResponse.json(
        { error: "Both the RAF and rendered JPEG must finish uploading before confirming" },
        { status: 400 },
      );
    }
    if (tagIds.length > 0) {
      const existingTags = await getDb()
        .select({ id: tags.id })
        .from(tags)
        .where(inArray(tags.id, tagIds));
      if (existingTags.length !== tagIds.length) {
        return NextResponse.json(
          { error: "One or more selected tags no longer exist" },
          { status: 400 },
        );
      }
    }

    const created = await getDb().transaction(async (tx) => {
      const existing = await tx
        .select({ id: photos.id, slug: photos.slug })
        .from(photos)
        .where(eq(photos.originalKey, originalKey))
        .limit(1);
      if (existing[0]) {
        return {
          existing: true,
          id: existing[0].id,
          slug: existing[0].slug,
          jobId: null as string | null,
        };
      }

      const base = slugify(title) || slugify(originalFilename.replace(/\.[^.]+$/, "")) || "photo";
      let slug = base;
      let suffix = 2;
      while (true) {
        const collision = await tx
          .select({ id: photos.id })
          .from(photos)
          .where(eq(photos.slug, slug))
          .limit(1);
        if (collision.length === 0) break;
        slug = `${base}-${suffix++}`;
      }

      const [photo] = await tx
        .insert(photos)
        .values({
          slug,
          title,
          caption,
          locationLabel: locationLabel || null,
          originalKey,
          originalFilename,
          originalBytes: originalHead.size,
          originalMime: originalHead.contentType || null,
          renderKey,
          renderMime: renderHead.contentType || null,
          renderBytes: renderHead.size,
          renderEngine: "macos-preview",
        })
        .returning({ id: photos.id, slug: photos.slug });

      if (tagIds.length > 0) {
        await tx
          .insert(photoTags)
          .values(tagIds.map((tagId) => ({ photoId: photo.id, tagId })));
      }

      const [job] = await tx
        .insert(photoJobs)
        .values({ photoId: photo.id, photoRevision: 1 })
        .returning({ id: photoJobs.id });

      return {
        existing: false,
        id: photo.id,
        slug: photo.slug,
        jobId: job.id,
      };
    });

    if (!created.existing && created.jobId) await triggerJobProcessing(created.jobId);
    return NextResponse.json(
      { photo: { id: created.id, slug: created.slug }, jobId: created.jobId, existing: created.existing },
      { status: created.existing ? 200 : 201 },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      const existing = await findPhotoIdByOriginalKey(originalKey);
      if (existing) return NextResponse.json({ photo: existing, existing: true }, { status: 200 });
    }
    console.error("Photo confirm failed", error);
    return NextResponse.json(
      { error: "Could not create the photo and processing job" },
      { status: 500 },
    );
  }
}
