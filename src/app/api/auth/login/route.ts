import { NextResponse, type NextRequest } from "next/server";
import { adminAuthAvailable, adminResponseHeaders, checkPassword, createSession } from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!adminAuthAvailable()) {
    return NextResponse.json({ error: "ADMIN_PASSWORD and SESSION_SECRET must be configured" }, { status: 503 });
  }
  const body = await request.json().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  if (!checkPassword(password)) {
    return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
  }
  const session = createSession();
  return adminResponseHeaders(session.value, session.maxAge);
}
