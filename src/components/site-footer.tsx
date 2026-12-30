import Link from "next/link";
import { site } from "@/config/site";
import { getDictionary, type Locale } from "@/i18n";
import { hasPublishedPosts } from "@/lib/content";
import { ArrowUpRight } from "./icons";

export function SiteFooter({ locale }: { locale: Locale }) {
  const dict = getDictionary("en");
  const blogsHref = locale === "zh" ? "/zh/blogs/" : "/blogs/";

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-inner">
          <div className="footer-identity">
            <p className="footer-name">{site.name}</p>
            <p className="footer-message">{dict.footer.message}</p>
          </div>
          <nav className="footer-links" aria-label={dict.footer.label}>
            <Link href="/photos/">{dict.footer.photographs}</Link>
            {hasPublishedPosts ? <Link href={blogsHref}>{dict.footer.blogs}</Link> : null}
            <a href={site.github} target="_blank" rel="noreferrer">
              {dict.footer.github}
              <ArrowUpRight size={13} />
            </a>
            <a href={`mailto:${site.email}`}>
              {dict.footer.email}
              <ArrowUpRight size={13} />
            </a>
            {hasPublishedPosts ? (
              <a href={locale === "zh" ? "/zh/feed.xml" : "/feed.xml"}>{dict.footer.rss}</a>
            ) : null}
          </nav>
        </div>
        <div className="footer-bottom">
          <span>{dict.footer.rights(new Date().getFullYear())}</span>
          <span>
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              © OpenStreetMap contributors
            </a>
          </span>
          <span>{dict.footer.built}</span>
        </div>
      </div>
    </footer>
  );
}
