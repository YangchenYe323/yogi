import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export const ADMIN_COOKIE = "yogi_admin";
const SESSION_AGE_SECONDS = 7 * 24 * 60 * 60;

export function adminAuthAvailable(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.SESSION_SECRET);
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function checkPassword(input: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return timingSafeEqual(digest(input), digest(expected));
}

function sign(expires: number): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  return createHmac("sha256", secret).update(String(expires)).digest("base64url");
}

export function createSession(): { value: string; maxAge: number } {
  const expires = Math.floor(Date.now() / 1000) + SESSION_AGE_SECONDS;
  return { value: `${expires}.${sign(expires)}`, maxAge: SESSION_AGE_SECONDS };
}

export function verifySession(value: string | undefined): boolean {
  if (!value) return false;
  const [expiresRaw, signature] = value.split(".");
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || !signature || expires < Math.floor(Date.now() / 1000)) return false;
  try {
    const expected = Buffer.from(sign(expires));
    const provided = Buffer.from(signature);
    return expected.length === provided.length && timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
}

export function isAdmin(request: NextRequest): boolean {
  return verifySession(request.cookies.get(ADMIN_COOKIE)?.value);
}

export function adminResponseHeaders(cookie: string, maxAge: number): NextResponse {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, cookie, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  });
  return response;
}

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
