import type { Metadata } from "next";
import { site } from "@/config/site";
import { getDictionary, type Locale } from "@/i18n";
import { getPost } from "./content";
import { photoPlaceText } from "./photo-location";
import type { Photo } from "./types";

const ogLocale: Record<Locale, string> = {
  en: "en_US",
  zh: "zh_CN",
};

const alternateOgLocale: Record<Locale, string> = {
  en: "zh_CN",
  zh: "en_US",
};

/** Only the blog exists in both languages; English lives at /blogs, Chinese at /zh/blogs. */
function blogAlternates(locale: Locale, path: string) {
  return {
    canonical: locale === "zh" ? `/zh${path}` : path,
    languages: {
      en: path,
      zh: `/zh${path}`,
      "x-default": path,
    },
  };
}

export function rootMetadata(locale: Locale): Metadata {
  const dict = getDictionary(locale);
  const isZh = locale === "zh";

  return {
    metadataBase: new URL(site.siteUrl),
    title: {
      default: dict.meta.title,
      template: `%s — ${site.name}`,
    },
    description: dict.meta.description,
    applicationName: site.name,
    authors: [{ name: site.name, url: site.github }],
    creator: site.name,
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: ogLocale[locale],
      title: dict.meta.title,
      description: dict.meta.description,
      url: isZh ? "/zh/blogs/" : "/",
    },
    twitter: {
      card: "summary_large_image",
      title: dict.meta.title,
      description: dict.meta.description,
    },
    alternates: {
      canonical: isZh ? "/zh/blogs/" : "/",
      types: {
        "application/rss+xml": isZh ? "/zh/feed.xml" : "/feed.xml",
      },
    },
    robots: { index: true, follow: true },
  };
}

export function homeMetadata(): Metadata {
  const dict = getDictionary("en");

  return {
    description: dict.meta.description,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: ogLocale.en,
      title: dict.meta.title,
      description: dict.meta.description,
      url: "/",
    },
    twitter: {
      card: "summary_large_image",
      title: dict.meta.title,
      description: dict.meta.description,
    },
  };
}

export function blogsMetadata(locale: Locale): Metadata {
  const dict = getDictionary(locale);
  return {
    title: dict.meta.blogsTitle,
    description: dict.meta.blogsDescription,
    alternates: blogAlternates(locale, "/blogs/"),
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: ogLocale[locale],
      alternateLocale: [alternateOgLocale[locale]],
      title: `${dict.meta.blogsTitle} — ${site.name}`,
      description: dict.meta.blogsDescription,
      url: locale === "zh" ? "/zh/blogs/" : "/blogs/",
    },
    twitter: {
      card: "summary_large_image",
      title: `${dict.meta.blogsTitle} — ${site.name}`,
      description: dict.meta.blogsDescription,
    },
  };
}

export function photosMetadata(): Metadata {
  const dict = getDictionary("en");
  return {
    title: dict.meta.photosTitle,
    description: dict.meta.photosDescription,
    alternates: { canonical: "/photos/" },
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: ogLocale.en,
      title: `${dict.meta.photosTitle} — ${site.name}`,
      description: dict.meta.photosDescription,
      url: "/photos/",
    },
    twitter: {
      card: "summary_large_image",
      title: `${dict.meta.photosTitle} — ${site.name}`,
      description: dict.meta.photosDescription,
    },
  };
}

export function photoMetadataForPhoto(photo: Photo): Metadata {
  const description = photo.caption || photo.alt;
  const displayTitle = photoPlaceText(photo) ?? photo.title;

  return {
    title: displayTitle,
    description,
    alternates: { canonical: `/photos/${photo.slug}/` },
    openGraph: {
      type: "article",
      siteName: site.name,
      locale: ogLocale.en,
      title: `${displayTitle} — ${site.name}`,
      description,
      url: `/photos/${photo.slug}/`,
      images: [{ url: photo.ogImage, width: 1200, height: 630, alt: photo.alt }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${displayTitle} — ${site.name}`,
      description,
      images: [photo.ogImage],
    },
  };
}

export function postMetadata(locale: Locale, slug: string): Metadata {
  const post = getPost(locale, slug);
  if (!post) return {};

  const coverImage = post.cover;
  const coverUrl = coverImage ? `${site.siteUrl}${coverImage.src}` : undefined;

  return {
    title: post.title,
    description: post.excerpt,
    alternates: blogAlternates(locale, `/blogs/${post.slug}/`),
    openGraph: {
      type: "article",
      siteName: site.name,
      locale: ogLocale[locale],
      alternateLocale: [alternateOgLocale[locale]],
      title: `${post.title} — ${site.name}`,
      description: post.excerpt,
      url: locale === "zh" ? `/zh/blogs/${post.slug}/` : `/blogs/${post.slug}/`,
      publishedTime: `${post.date}T12:00:00Z`,
      authors: [site.name],
      tags: post.tags,
      images: coverUrl ? [{ url: coverUrl, alt: coverImage?.alt ?? post.title }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: `${post.title} — ${site.name}`,
      description: post.excerpt,
      images: coverUrl ? [coverUrl] : undefined,
    },
  };
}
