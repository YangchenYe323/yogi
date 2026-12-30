import type { Locale } from "@/i18n";
import type { Post } from "@/lib/types";

type PostCoverProps = {
  post: Post;
  locale: Locale;
  sizes: string;
  priority?: boolean;
  className?: string;
};

export function PostCover({ post, locale, sizes, priority = false, className }: PostCoverProps) {
  if (!post.cover) return null;

  return (
    <div className={`post-cover-image${className ? ` ${className}` : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- prebuilt static diagram */}
      <img
        src={post.cover.src}
        alt={post.cover.alt ?? post.title}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
      />
    </div>
  );
}
