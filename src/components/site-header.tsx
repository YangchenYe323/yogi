import Link from "next/link";
import { site } from "@/config/site";
import { getDictionary, type Locale } from "@/i18n";
import { hasPublishedPosts } from "@/lib/content";
import { Mark } from "./icons";

export function SiteHeader({ locale }: { locale: Locale }) {
  // Site chrome stays English in both languages; only the blog content is translated.
  const dict = getDictionary("en");
  const photosHref = "/photos/";
  const blogsHref = locale === "zh" ? "/zh/blogs/" : "/blogs/";

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="wordmark" aria-label={`${site.name} — ${dict.nav.home}`}>
          <Mark />
          <span>{site.wordmark}</span>
        </Link>
        <nav className="site-nav" aria-label={dict.nav.primaryLabel}>
          <Link href={photosHref}>{dict.nav.photos}</Link>
          {hasPublishedPosts ? <Link href={blogsHref}>{dict.nav.blogs}</Link> : null}
        </nav>
      </div>
    </header>
  );
}
