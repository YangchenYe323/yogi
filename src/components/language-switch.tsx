"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { getDictionary, locales, switchLocalePath, type Locale } from "@/i18n";

const LABELS: Record<Locale, string> = { en: "EN", zh: "中文" };

export function LanguageSwitch({ locale }: { locale: Locale }) {
  const pathname = usePathname() ?? "/";
  const dict = getDictionary("en");
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const isBlogsRoute =
    normalized === "/blogs" ||
    normalized.startsWith("/blogs/") ||
    normalized === "/zh/blogs" ||
    normalized.startsWith("/zh/blogs/");

  // The site is English-only outside the blog; only the blog is bilingual.
  if (!isBlogsRoute) return null;

  return (
    <div className="language-switch" role="group" aria-label={dict.language.label}>
      {locales.map((target) => {
        const active = target === locale;
        return (
          <Fragment key={target}>
            {target === "zh" ? (
              <span className="language-separator" aria-hidden="true">
                /
              </span>
            ) : null}
            <Link
              href={switchLocalePath(pathname, target)}
              className={active ? "is-active" : undefined}
              aria-current={active ? "page" : undefined}
              title={target === "en" ? dict.language.switchToEn : dict.language.switchToZh}
              data-language-switch={target}
              lang={target === "zh" ? "zh-CN" : "en"}
            >
              {LABELS[target]}
            </Link>
          </Fragment>
        );
      })}
    </div>
  );
}
