import { en, type Dictionary, type TitleLine } from "./en";
import { zh } from "./zh";
import type { Locale } from "./config";

const dictionaries: Record<Locale, Dictionary> = { en, zh };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

export type { Dictionary, TitleLine };
export * from "./config";
