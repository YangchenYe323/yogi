#!/usr/bin/env node
/**
 * Compile blogs/<locale>/*.md into the artifacts the website imports:
 * src/generated/posts.json plus per-language RSS feeds, a sitemap, and robots.txt.
 *
 * Markdown rendering happens here, at build time. Next.js consumes HTML + JSON;
 * the deployed site has no Markdown parser and no content database.
 *
 * Figure helper:
 *
 *   :::figure /diagrams/example.svg | Alt text | Caption for the figure.
 *   :::
 */
import { existsSync, watch } from "node:fs";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { Marked } from "marked";
import { loadLocalEnv } from "./lib/env.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const POSTS_ROOT = path.join(ROOT, "blogs");
const LOCALES = ["en", "zh"];
const POST_MANIFEST = path.join(ROOT, "src/generated/posts.json");
const SITE_PATH = path.join(ROOT, "src/config/site.json");
const WATCH = process.argv.includes("--watch");

loadLocalEnv(ROOT);

const site = JSON.parse(await readFile(SITE_PATH, "utf8"));
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://example.com").replace(/\/$/, "");

const FEED_META = {
  en: {
    title: `${site.name} — Blogs`,
    description: "Occasional essays and field notes by Yangchen Ye, newest first.",
    language: "en-us",
  },
  zh: {
    title: `${site.name} — 博客`,
    description: "Yangchen Ye 的博客文章，按时间倒序排列。",
    language: "zh-cn",
  },
};

function fail(message) {
  throw new Error(message);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function stripTags(value) {
  return String(value ?? "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function slugifyHeading(value) {
  return (
    value
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "section"
  );
}

function assertSlug(slug, context) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    fail(`${context}: invalid slug "${slug}" — use lowercase letters, numbers, and hyphens.`);
  }
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function localizePath(locale, relativePath) {
  if (locale === "en") return relativePath;
  return relativePath === "/" ? "/zh/" : `/zh${relativePath}`;
}

function countReadingUnits(text) {
  const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length;
  const latin = (text.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, " ").match(/[A-Za-z0-9]+(?:['’’-][A-Za-z0-9]+)*/g) ?? []).length;
  return cjk + latin;
}

async function writeFileAtomic(filePath, content) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  await writeFile(tmp, content);
  await rename(tmp, filePath);
}

/* --------------------------------------------------------------------------
   Markup helpers
   -------------------------------------------------------------------------- */

/**
 * Turn the figure directive into placeholder divs, compile the Markdown, then
 * swap the placeholders for final HTML. Doing the swap after marked.run means
 * generated HTML is never reinterpreted as Markdown.
 */
function preprocessDirectives(markdown, { figureCount }) {
  const slots = [];
  const pattern =
    /^:::figure[ \t]+(\S+)[ \t]*\|[ \t]*([^|\n]+?)[ \t]*\|[ \t]*([^\n]+?)[ \t]*\n:::[ \t]*$/gm;

  const preprocessed = markdown.replace(pattern, (whole, figureSrc, figureAlt, figureCaption) => {
    const number = ++figureCount.value;
    const src = figureSrc;
    if (!src.startsWith("/") || src.includes("..")) fail(`Figure paths must be root-relative under public/: "${src}"`);
    const asset = path.join(ROOT, "public", src.replace(/^\//, ""));
    if (!existsSync(asset)) fail(`Figure asset not found: public${src}.`);
    const html = [
      `<figure class="prose-figure">`,
      `<img src="${escapeHtml(src)}" alt="${escapeHtml(figureAlt)}" loading="lazy" decoding="async">`,
      `<figcaption><span class="fig-number">Fig. ${number}</span><span>${escapeHtml(figureCaption)}</span></figcaption>`,
      `</figure>`,
    ].join("");

    slots.push(html);
    return `\n\n<div data-yogi-slot="${slots.length - 1}"></div>\n\n`;
  });

  return { preprocessed, slots };
}

function renderMarkdown(markdown, context) {
  const slugCounts = new Map();
  const marked = new Marked({ gfm: true, breaks: false });
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const base = slugifyHeading(stripTags(inner));
        const count = (slugCounts.get(base) ?? 0) + 1;
        slugCounts.set(base, count);
        const id = count === 1 ? base : `${base}-${count}`;
        return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
      },
      image({ href, title, text }) {
        return `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}" loading="lazy" decoding="async"${title ? ` title="${escapeHtml(title)}"` : ""}>`;
      },
    },
  });

  const { preprocessed, slots } = preprocessDirectives(markdown, context);
  const compiled = marked.parse(preprocessed);
  return compiled.replace(/<div data-yogi-slot="(\d+)"><\/div>/g, (_, index) => slots[Number(index)] ?? "");
}

function extractHeadings(html) {
  const headings = [];
  for (const match of html.matchAll(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)) {
    headings.push({ depth: Number(match[1]), id: match[2], text: stripTags(match[3]) });
  }
  return headings;
}

/* --------------------------------------------------------------------------
   Feeds and sitemap
   -------------------------------------------------------------------------- */

function renderFeed(locale, posts) {
  const meta = FEED_META[locale];
  const blogsPath = localizePath(locale, "/blogs/");
  const items = posts
    .map((post) => {
      const url = `${SITE_URL}${localizePath(locale, `/blogs/${post.slug}/`)}`;
      const body = post.html.replaceAll("]]>", "]]&gt;");
      return [
        `    <item>`,
        `      <title>${escapeXml(post.title)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <pubDate>${new Date(`${post.date}T12:00:00Z`).toUTCString()}</pubDate>`,
        `      <category>${escapeXml(post.category)}</category>`,
        `      <description>${escapeXml(post.excerpt)}</description>`,
        `      <content:encoded><![CDATA[${body}]]></content:encoded>`,
        `    </item>`,
      ].join("\n");
    })
    .join("\n");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">`,
    `  <channel>`,
    `    <title>${escapeXml(meta.title)}</title>`,
    `    <link>${escapeXml(`${SITE_URL}${blogsPath}`)}</link>`,
    `    <description>${escapeXml(meta.description)}</description>`,
    `    <language>${meta.language}</language>`,
    `    <atom:link href="${escapeXml(`${SITE_URL}${locale === "en" ? "/feed.xml" : "/zh/feed.xml"}`)}" rel="self" type="application/rss+xml"/>`,
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    items,
    `  </channel>`,
    `</rss>`,
    ``,
  ].join("\n");
}

function renderSitemap(postsByLocale) {
  const urls = [];
  const hasPosts = postsByLocale.en.length > 0 || postsByLocale.zh.length > 0;
  // Home and photographs are English-only; notes exist in both languages.
  urls.push(
    { loc: "/", lastmod: null },
    // Individual photo pages are runtime data from Postgres, so this static
    // build-time sitemap intentionally lists only the dynamic gallery entry.
    { loc: "/photos/", lastmod: null },
    ...(hasPosts
      ? [
          { loc: "/blogs/", lastmod: postsByLocale.en[0]?.date ?? null },
          ...postsByLocale.en.map((post) => ({ loc: `/blogs/${post.slug}/`, lastmod: post.date })),
          { loc: "/zh/blogs/", lastmod: postsByLocale.zh[0]?.date ?? null },
          ...postsByLocale.zh.map((post) => ({ loc: `/zh/blogs/${post.slug}/`, lastmod: post.date })),
        ]
      : []),
  );
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls.map(({ loc, lastmod }) =>
      [
        `  <url>`,
        `    <loc>${escapeXml(`${SITE_URL}${loc}`)}</loc>`,
        ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
        `  </url>`,
      ].join("\n"),
    ),
    `</urlset>`,
    ``,
  ].join("\n");
}

/* --------------------------------------------------------------------------
   Build
   -------------------------------------------------------------------------- */

async function build() {
  const postsByLocale = Object.fromEntries(LOCALES.map((locale) => [locale, []]));

  for (const locale of LOCALES) {
    const dir = path.join(POSTS_ROOT, locale);
    if (!existsSync(dir)) fail(`Missing posts directory: ${path.relative(ROOT, dir)}`);
    const filenames = (await readdir(dir)).filter((name) => /\.md$/i.test(name)).sort();

    for (const filename of filenames) {
      const sourceFile = `blogs/${locale}/${filename}`;
      const raw = await readFile(path.join(dir, filename), "utf8");
      let file;
      try {
        file = matter(raw);
      } catch (error) {
        fail(`${sourceFile}: could not parse frontmatter — ${error.message}`);
      }
      const data = file.data ?? {};
      if (data.draft === true) continue;

      const slug = String(data.slug ?? filename.replace(/\.md$/i, ""));
      assertSlug(slug, sourceFile);
      if (postsByLocale[locale].some((post) => post.slug === slug)) fail(`${sourceFile}: duplicate slug "${slug}" in ${locale}.`);

      const date = String(data.date ?? "").slice(0, 10);
      if (!validDate(date)) fail(`${sourceFile}: frontmatter "date" must be YYYY-MM-DD.`);
      if (!data.title) fail(`${sourceFile}: frontmatter "title" is required.`);

      const title = String(data.title).trim();
      const category = String(data.category ?? (locale === "zh" ? "博客" : "Blog")).trim();
      let cover = null;
      if (data.coverPhoto) fail(`${sourceFile}: coverPhoto is no longer supported; use coverImage.`);
      if (data.coverImage) {
        const src = String(data.coverImage);
        if (!src.startsWith("/") || src.includes("..")) fail(`${sourceFile}: coverImage must be root-relative under public/.`);
        if (!existsSync(path.join(ROOT, "public", src.replace(/^\//, "")))) fail(`${sourceFile}: coverImage not found: public${src}.`);
        cover = { kind: "image", src, alt: data.coverAlt ? String(data.coverAlt) : null };
      }

      const figureCount = { value: 0 };
      let html;
      try {
        html = renderMarkdown(file.content, { figureCount });
      } catch (error) {
        fail(`${sourceFile}: ${error.message}`);
      }
      if (!html.trim()) fail(`${sourceFile}: post body is empty.`);

      const text = stripTags(html);
      const units = countReadingUnits(`${title} ${text}`);
      const readingMinutes = Math.max(1, Math.ceil(units / (locale === "zh" ? 320 : 220)));
      const excerptLength = locale === "zh" ? 80 : 180;
      const excerpt = String(data.excerpt ?? `${text.slice(0, excerptLength).trim()}…`).trim();

      postsByLocale[locale].push({
        slug,
        locale,
        title,
        date,
        category,
        excerpt,
        readingMinutes,
        wordCount: units,
        featured: Boolean(data.featured),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        cover,
        html,
        headings: extractHeadings(html),
        sourceFile,
      });
    }

    postsByLocale[locale].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  }

  // Every published slug must exist in both languages, otherwise the global
  // language switch could point at a 404. Draft both files to hide an article.
  const slugsByLocale = Object.fromEntries(LOCALES.map((locale) => [locale, new Set(postsByLocale[locale].map((post) => post.slug))]));
  const allSlugs = new Set(LOCALES.flatMap((locale) => [...slugsByLocale[locale]]));
  const gaps = [];
  for (const slug of allSlugs) {
    for (const locale of LOCALES) {
      if (!slugsByLocale[locale].has(slug)) gaps.push(`blogs/${locale}/${slug}.md`);
    }
  }
  if (gaps.length > 0) {
    fail(`Missing translations for a published note: ${gaps.join(", ")}. Add the translation, or set "draft: true" in both language files.`);
  }

  const buildStats = Object.fromEntries(LOCALES.map((locale) => [locale, postsByLocale[locale].length]));
  for (const locale of LOCALES) {
    for (const post of postsByLocale[locale]) delete post.sourceFile;
  }
  const allPosts = LOCALES.flatMap((locale) => postsByLocale[locale]).sort(
    (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
  );

  await writeFileAtomic(
    POST_MANIFEST,
    `${JSON.stringify({ generatedAt: new Date().toISOString(), posts: allPosts }, null, 2)}\n`,
  );
  await writeFileAtomic(path.join(ROOT, "public/feed.xml"), renderFeed("en", postsByLocale.en));
  await writeFileAtomic(path.join(ROOT, "public/zh/feed.xml"), renderFeed("zh", postsByLocale.zh));
  await writeFileAtomic(path.join(ROOT, "public/sitemap.xml"), renderSitemap(postsByLocale));
  await writeFileAtomic(
    path.join(ROOT, "public/robots.txt"),
    `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
  );

  const totalWords = allPosts.reduce((sum, post) => sum + post.wordCount, 0);
  console.log(
    `  ${LOCALES.map((locale) => `${buildStats[locale]} ${locale.toUpperCase()}`).join(" + ")} posts compiled · ${totalWords} reading units`,
  );
  for (const locale of LOCALES) {
    for (const post of postsByLocale[locale]) {
      console.log(`    [${locale}] ${post.date}  ${post.slug}  (${post.readingMinutes} min, ${figureCountLabel(post.html)})`);
    }
  }
}

function figureCountLabel(html) {
  const count = (html.match(/<figure\b/g) ?? []).length;
  return `${count} figure${count === 1 ? "" : "s"}`;
}

async function run() {
  const started = Date.now();
  console.log("\nCompiling blogs/en + blogs/zh → posts.json, feeds, sitemap.xml");
  await build();
  console.log(`✓ content built in ${((Date.now() - started) / 1000).toFixed(3)} s\n`);
}

let building = false;
let queued = false;

async function rebuild() {
  if (building) {
    queued = true;
    return;
  }
  building = true;
  try {
    await run();
  } catch (error) {
    console.error(`\n✗ content build failed: ${error.message}\n`);
    if (!WATCH) process.exitCode = 1;
  } finally {
    building = false;
    if (queued) {
      queued = false;
      await rebuild();
    }
  }
}

await rebuild();

if (WATCH) {
  let timer;
  const trigger = (changedPath) => {
    if (changedPath && !/\.(md|json|svg|ya?ml)$/i.test(changedPath)) return;
    clearTimeout(timer);
    timer = setTimeout(() => rebuild(), 180);
  };
  watch(POSTS_ROOT, { recursive: true }, (_, filename) => trigger(filename));
  console.log("Watching blogs/ for changes… (Ctrl+C to stop)\n");
  setInterval(() => {}, 1 << 30);
}
