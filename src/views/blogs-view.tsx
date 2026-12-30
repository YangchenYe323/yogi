import Link from "next/link";
import { ArrowUpRight } from "@/components/icons";
import { LanguageSwitch } from "@/components/language-switch";
import { TitleLines } from "@/components/title-lines";
import { getDictionary, localizePath, type Locale } from "@/i18n";
import { postsFor } from "@/lib/content";
import { formatDayMonth, formatYear } from "@/lib/format";

export function BlogsView({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const notes = postsFor(locale);

  const years = new Map<string, typeof notes>();
  for (const post of notes) {
    const year = post.date.slice(0, 4);
    const bucket = years.get(year);
    if (bucket) bucket.push(post);
    else years.set(year, [post]);
  }

  return (
    <div className="notes-page">
      <header className="page-head container">
        <div className="page-head-top">
          <p className="eyebrow">{dict.blogs.eyebrow}</p>
          <LanguageSwitch locale={locale} />
        </div>
        <h1 className="display-title page-title">
          <TitleLines lines={dict.blogs.titleLines} />
        </h1>
        <p className="page-lede">{dict.blogs.lede}</p>
      </header>

      <div className="container page-body">
        <div className="notes-panel">
          {notes.length === 0 ? (
            <p className="empty-state">{dict.blogs.empty}</p>
          ) : (
            [...years.entries()].map(([, yearNotes]) => (
              <section className="notes-year" key={yearNotes[0].date.slice(0, 4)}>
                <div className="notes-year-head">
                  <h2>{formatYear(yearNotes[0].date, locale)}</h2>
                  <span>{dict.blogs.yearCount(yearNotes.length)}</span>
                </div>
                <ol className="notes-list">
                  {yearNotes.map((post) => (
                    <li key={post.slug}>
                      <article className="note-row">
                        <time className="note-row-date" dateTime={post.date}>
                          {formatDayMonth(post.date, locale)}
                        </time>
                        <div className="note-row-main">
                          <h3 className="note-row-title">
                            <Link href={localizePath(locale, `/blogs/${post.slug}/`)}>
                              <span>{post.title}</span>
                              <span className="note-row-arrow" aria-hidden="true">
                                <ArrowUpRight size={17} />
                              </span>
                            </Link>
                          </h3>
                          <div className="post-meta">
                            <span>{post.category}</span>
                            <span className="post-meta-dot" aria-hidden="true" />
                            <span>{dict.article.readTime(post.readingMinutes)}</span>
                          </div>
                        </div>
                      </article>
                    </li>
                  ))}
                </ol>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
