import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Photo pages are dynamic and read Postgres at request time. The blog remains
  // build-time rendered inside the same app.
  trailingSlash: true,
  // The floating dev status badge sits over the lower-left of the gallery.
  // Runtime errors still surface; only the idle/rendering indicator is hidden.
  devIndicators: false,
  // `next dev` is normally opened at localhost; allow the explicit loopback
  // address and the current LAN address so HMR and dev assets work from the
  // desktop and from a phone on the same network.
  allowedDevOrigins: ["127.0.0.1", "192.168.88.3"],
  experimental: {
    // Two root layouts (English at /, Chinese at /zh) need a top-level 404.
    globalNotFound: true,
  },
  images: {
    // Published image variants are generated locally and served from the CDN.
    // We never send originals through Vercel's image optimizer.
    unoptimized: true,
  },
};

export default nextConfig;
