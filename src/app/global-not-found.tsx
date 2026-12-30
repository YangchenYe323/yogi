import type { Metadata } from "next";
import Link from "next/link";
import "@fontsource-variable/newsreader/wght.css";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/dm-sans/wght.css";
import "./globals.css";
import { ArrowRight } from "@/components/icons";
import { hasPublishedPosts } from "@/lib/content";

export const metadata: Metadata = {
  title: "Page not found — Yangchen Ye",
  description: "This page has wandered off.",
};

export default function GlobalNotFound() {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <main id="main" className="container not-found">
          <p className="not-found-label">404</p>
          <h1 className="not-found-title">
            This page has wandered off.
            <span lang="zh-CN">这一页走丢了。</span>
          </h1>
          <p className="not-found-text">
            It may have moved, or the link might be a little off. The photographs
            {hasPublishedPosts ? " and notes" : ""} are still close by.
            <span lang="zh-CN">
              它也许搬去了别处，或者链接有点偏差。照片{hasPublishedPosts ? "和笔记" : ""}都还在附近。
            </span>
          </p>
          <div className="not-found-actions">
            <Link className="button button--primary" href="/">
              <span>Back to the front page</span>
              <ArrowRight />
            </Link>
            {hasPublishedPosts ? (
              <Link className="button button--secondary" href="/zh/blogs/">
                <span lang="zh-CN">阅读中文博客</span>
                <ArrowRight />
              </Link>
            ) : null}
          </div>
        </main>
      </body>
    </html>
  );
}
