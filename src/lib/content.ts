import postManifestJson from "@/generated/posts.json";
import type { Locale } from "@/i18n/config";
import type { Post, PostManifest } from "./types";

const postManifest = postManifestJson as unknown as PostManifest;

export const allPosts: Post[] = [...postManifest.posts].sort(
  (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
);

/** Blog navigation stays out of the site until at least one post is published. */
export const hasPublishedPosts = allPosts.length > 0;

export function postsFor(locale: Locale): Post[] {
  return allPosts.filter((post) => post.locale === locale);
}

export function getPost(locale: Locale, slug: string): Post | undefined {
  return postsFor(locale).find((post) => post.slug === slug);
}

export function getPostNeighbours(
  locale: Locale,
  slug: string,
): { previous: Post | null; next: Post | null } {
  const localized = postsFor(locale);
  const index = localized.findIndex((post) => post.slug === slug);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: index > 0 ? localized[index - 1] : null,
    next: index < localized.length - 1 ? localized[index + 1] : null,
  };
}

export function postLocalesForSlug(slug: string): Locale[] {
  return [...new Set(allPosts.filter((post) => post.slug === slug).map((post) => post.locale))];
}
