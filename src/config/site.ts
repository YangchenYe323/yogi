import siteContent from "./site.json";

export const site = {
  ...siteContent,
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://example.com").replace(/\/$/, ""),
} as const;
