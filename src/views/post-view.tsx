import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "@/components/icons";
import { LanguageSwitch } from "@/components/language-switch";
import { PostCover } from "@/components/post-cover";
import { getDictionary, localizePath, type Locale } from "@/i18n";
import { getPost, getPostNeighbours } from "@/lib/content";
import { formatDate } from "@/lib/format";

export function PostView({ locale, slug }: { locale: Locale; slug: string }) {
  const post = getPost(locale, slug);
  if (!post) notFound();

  const dict = getDictionary(locale);
  const { previous, next } = getPostNeighbours(locale, slug);
  const blogsHref = localizePath(locale, "/blogs/");

  return (
    <article className="post-page">
      <header className="post-header container">
        <div className="post-topline">
          <Link className="back-link" href={blogsHref}>
            <ArrowLeft size={14} />
            <span>{dict.article.allBlogs}</span>
          </Link>
          <LanguageSwitch locale={locale} />
        </div>
        <div className="post-kicker">
          <span>{post.category}</span>
        </div>
        <h1 className="post-title">{post.title}</h1>
        <p className="post-deck">{post.excerpt}</p>
        <div className="post-meta">
          <time dateTime={post.date}>{formatDate(post.date, locale)}</time>
          <span className="post-meta-dot" aria-hidden="true" />
          <span>{dict.article.readTime(post.readingMinutes)}</span>
        </div>
      </header>

      {post.cover ? (
        <div className="post-cover container">
          <PostCover post={post} locale={locale} sizes="(min-width: 1200px) 1040px, 100vw" priority />
        </div>
      ) : null}

      <div className="post-body">
        <div className="prose" dangerouslySetInnerHTML={{ __html: post.html }} />
      </div>

      {post.tags.length > 0 ? (
        <footer className="post-footer">
          <div className="post-tags" role="group" aria-label={dict.article.tagsLabel}>
            {post.tags.map((tag) => (
              <span className="tag-pill" key={tag}>
                {tag}
              </span>
            ))}
          </div>
        </footer>
      ) : null}

      <nav className="post-nav container" aria-label={dict.article.moreBlogs}>
        {previous ? (
          <Link className="detail-nav-link detail-nav-link--prev" href={localizePath(locale, `/blogs/${previous.slug}/`)}>
            <span className="detail-nav-label">
              <ArrowLeft size={13} />
              <span>{dict.article.newer}</span>
            </span>
            <span className="detail-nav-title">{previous.title}</span>
          </Link>
        ) : (
          <div className="detail-nav-empty" aria-hidden="true" />
        )}
        {next ? (
          <Link className="detail-nav-link detail-nav-link--next" href={localizePath(locale, `/blogs/${next.slug}/`)}>
            <span className="detail-nav-label">
              <span>{dict.article.older}</span>
              <ArrowRight size={13} />
            </span>
            <span className="detail-nav-title">{next.title}</span>
          </Link>
        ) : null}
      </nav>
    </article>
  );
}
