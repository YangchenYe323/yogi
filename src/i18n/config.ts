export const locales = ["en", "zh"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "en";

export const htmlLang: Record<Locale, string> = {
  en: "en",
  zh: "zh-CN",
};

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/** Add the locale prefix to an app-relative path. English lives at the root. */
export function localizePath(locale: Locale, path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (locale === "en") return normalized;
  if (normalized === "/") return "/zh/";
  return `/zh${normalized}`;
}

export function stripLocalePrefix(pathname: string): string {
  const stripped = pathname.replace(/^\/zh(?=\/|$)/, "");
  return stripped.startsWith("/") ? stripped : `/${stripped}`;
}

/** Map the current pathname to its counterpart in the other language. */
export function switchLocalePath(pathname: string, target: Locale): string {
  const base = stripLocalePrefix(pathname);
  const normalized = base === "/" || base.endsWith("/") ? base : `${base}/`;
  return localizePath(target, normalized === "" ? "/" : normalized);
}

export function otherLocale(locale: Locale): Locale {
  return locale === "en" ? "zh" : "en";
}

export const pathPrefix: Record<Locale, string> = {
  en: "",
  zh: "/zh",
};
