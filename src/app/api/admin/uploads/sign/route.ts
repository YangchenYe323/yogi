import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isAdmin, unauthorized } from "@/lib/admin-auth";
import { presignPrivatePut } from "@/lib/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeName(value: unknown): string {
  const base = String(value ?? "").replaceAll("\\", "/").split("/").pop() ?? "";
  return base.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 180);
}

export async function POST(request: NextRequest) {
  if (!isAdmin(request)) return unauthorized();
  const body = await request.json().catch(() => null);
  const originalFilename = safeName(body?.originalFilename);
  const renderFilename = safeName(body?.renderFilename);
  if (!/\.raf$/i.test(originalFilename)) return NextResponse.json({ error: "The original must be a .RAF file" }, { status: 400 });
  if (!/\.jpe?g$/i.test(renderFilename)) return NextResponse.json({ error: "The rendered master must be a .jpg or .jpeg file" }, { status: 400 });

  const uploadId = randomUUID();
  const originalKey = `originals/incoming/${uploadId}/${originalFilename}`;
  const renderKey = `renders/incoming/${uploadId}/${renderFilename}`;
  try {
    const [originalUrl, renderUrl] = await Promise.all([
      presignPrivatePut(originalKey, "image/x-fuji-raf"),
      presignPrivatePut(renderKey, "image/jpeg"),
    ]);
    return NextResponse.json({
      uploadId,
      original: { key: originalKey, url: originalUrl, headers: { "Content-Type": "image/x-fuji-raf" } },
      render: { key: renderKey, url: renderUrl, headers: { "Content-Type": "image/jpeg" } },
    });
  } catch (error) {
    console.error("Presign failed", error);
    return NextResponse.json({ error: "Could not sign the upload URLs" }, { status: 500 });
  }
}
