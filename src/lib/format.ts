import type { Locale } from "@/i18n/config";

const intlLocale: Record<Locale, string> = {
  en: "en-US",
  zh: "zh-CN",
};

export function parseDateOnly(value: string): Date {
  // Capture dates have no timezone. Anchor at noon UTC so formatting never
  // slips a day in a different server timezone.
  return new Date(`${value}T12:00:00Z`);
}

export function formatDate(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale[locale], {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parseDateOnly(value));
}

export function formatMonthYear(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale[locale], {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(parseDateOnly(value));
}

export function formatShortDate(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale[locale], {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parseDateOnly(value));
}

export function formatDayMonth(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale[locale], {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parseDateOnly(value));
}

export function formatYear(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale[locale], {
    year: "numeric",
    timeZone: "UTC",
  }).format(parseDateOnly(value));
}

export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale[locale]).format(value);
}

export function padNumber(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}
