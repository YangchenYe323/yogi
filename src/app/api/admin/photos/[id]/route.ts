import { eq, inArray } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { photoTags, photos, tags } from "@/db/schema";
import { isAdmin, unauthorized } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = { params: Promise<{ id: string }> };

type PhotoUpdate = {
  isHidden?: boolean;
  title?: string;
  caption?: string;
  locationLabel?: string | null;
};

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!isAdmin(request)) return unauthorized();
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const updates: PhotoUpdate = {};
  if (typeof body.isHidden === "boolean") updates.isHidden = body.isHidden;
  if (typeof body.title === "string") {
    if (!body.title.trim()) return NextResponse.json({ error: "Title cannot be blank" }, { status: 400 });
    updates.title = body.title.trim();
  }
  if (typeof body.caption === "string") updates.caption = body.caption.trim();
  if (typeof body.locationLabel === "string") {
    updates.locationLabel = body.locationLabel.trim() || null;
  }

  let tagIds: string[] | undefined;
  if (Object.prototype.hasOwnProperty.call(body, "tagIds")) {
    if (!Array.isArray(body.tagIds)) {
      return NextResponse.json({ error: "tagIds must be an array" }, { status: 400 });
    }
    tagIds = [
      ...new Set<string>(
        body.tagIds
          .map((tagId: unknown) => (typeof tagId === "string" ? tagId.trim() : ""))
          .filter((tagId: string) => tagId.length > 0),
      ),
    ];
    if (tagIds.length > 50) return NextResponse.json({ error: "Too many tags" }, { status: 400 });
    if (tagIds.some((tagId) => !UUID_RE.test(tagId))) {
      return NextResponse.json({ error: "Invalid tag selection" }, { status: 400 });
    }
  }

  if (Object.keys(updates).length === 0 && tagIds === undefined) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  try {
    const db = getDb();
    if (tagIds && tagIds.length > 0) {
      const existingTags = await db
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

    const outcome = await db.transaction(async (tx) => {
      const found = await tx.select({ id: photos.id }).from(photos).where(eq(photos.id, id)).limit(1);
      if (!found[0]) return "not-found" as const;

      if (Object.keys(updates).length > 0) {
        await tx.update(photos).set(updates).where(eq(photos.id, id));
      }
      if (tagIds !== undefined) {
        await tx.delete(photoTags).where(eq(photoTags.photoId, id));
        if (tagIds.length > 0) {
          await tx.insert(photoTags).values(tagIds.map((tagId) => ({ photoId: id, tagId })));
        }
      }
      return "ok" as const;
    });

    if (outcome === "not-found") return NextResponse.json({ error: "Photo not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Photo update failed", error);
    return NextResponse.json({ error: "Could not update the photo" }, { status: 500 });
  }
}
