import { count, eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { isUniqueViolation } from "@/db/errors";
import { photoTags, tags } from "@/db/schema";
import { isAdmin, unauthorized } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isAdmin(request)) return unauthorized();
  try {
    const rows = await getDb()
      .select({
        id: tags.id,
        name: tags.name,
        photoCount: count(photoTags.photoId),
      })
      .from(tags)
      .leftJoin(photoTags, eq(photoTags.tagId, tags.id))
      .groupBy(tags.id, tags.name)
      .orderBy(sql`lower(${tags.name})`, tags.name);
    return NextResponse.json({
      tags: rows.map((row) => ({
        id: row.id,
        name: row.name,
        photoCount: Number(row.photoCount ?? 0),
      })),
    });
  } catch (error) {
    console.error("Admin tags query failed", error);
    return NextResponse.json({ error: "Could not load tags" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isAdmin(request)) return unauthorized();
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return NextResponse.json({ error: "Tag name is required" }, { status: 400 });
  if (name.length > 80) {
    return NextResponse.json({ error: "Tag name must be 80 characters or fewer" }, { status: 400 });
  }

  try {
    const [tag] = await getDb().insert(tags).values({ name }).returning({
      id: tags.id,
      name: tags.name,
    });
    return NextResponse.json(
      {
        tag: {
          id: tag.id,
          name: tag.name,
          photoCount: 0,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json({ error: "A tag with that name already exists" }, { status: 409 });
    }
    console.error("Tag creation failed", error);
    return NextResponse.json({ error: "Could not create the tag" }, { status: 500 });
  }
}
