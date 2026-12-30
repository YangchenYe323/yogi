#!/usr/bin/env node
/**
 * End-to-end checks against a running preview (`pnpm start` or `pnpm dev`).
 *
 *   pnpm preview          # one terminal: build + static preview
 *   pnpm check            # other terminal: everything below
 *
 * Exercises every URL in the bilingual sitemap at three viewport widths:
 * rendering, image decoding, overflow, metadata, language switching, heading
 * order, internal links, axe-core, plus real interaction tests for the
 * language toggle when a bilingual post is published.
 */
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.env.CHECK_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const AXE_SOURCE = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");
const POST_MANIFEST = JSON.parse(await readFile(path.join(ROOT, "src/generated/posts.json"), "utf8"));

const failures = [];
const notes = [];
const linkResults = new Map();
const lcpSamples = [];

function fail(scope, message) {
  failures.push(`${scope}: ${message}`);
}

function isZhRoute(route) {
  return route === "/zh/" || route.startsWith("/zh/");
}

function basePath(route) {
  const stripped = route.replace(/^\/zh(?=\/|$)/, "") || "/";
  if (stripped === "/") return "/";
  return stripped.endsWith("/") ? stripped : `${stripped}/`;
}

function expectedLocaleHref(route, locale) {
  const base = basePath(route);
  if (locale === "en") return base;
  return base === "/" ? "/zh/" : `/zh${base}`;
}

function expectedLang(route) {
  return isZhRoute(route) ? "zh-CN" : "en";
}

function isBlogsRoute(route) {
  return (
    route === "/blogs/" ||
    route.startsWith("/blogs/") ||
    route === "/zh/blogs/" ||
    route.startsWith("/zh/blogs/")
  );
}

function routeFromUrl(loc) {
  const url = new URL(loc);
  return `${url.pathname}${url.search}`;
}

async function sitemapRoutes() {
  const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => routeFromUrl(match[1]));
  if (routes.length === 0) throw new Error("No routes found in sitemap.xml. Build the site first.");
  return routes;
}

async function checkFeeds() {
  const feeds = [
    { path: "/feed.xml", language: "en-us", title: "Blogs", locale: "en" },
    { path: "/zh/feed.xml", language: "zh-cn", title: "博客", locale: "zh" },
  ];
  for (const feed of feeds) {
    const response = await fetch(`${BASE}${feed.path}`);
    const text = await response.text();
    if (!response.ok) fail("feed", `${feed.path} returned ${response.status}`);
    if (!text.includes(`<language>${feed.language}</language>`)) fail("feed", `${feed.path} has the wrong language`);
    if (!text.includes(feed.title)) fail("feed", `${feed.path} is missing localized title text`);
    if (text.includes("/writing/")) fail("feed", `${feed.path} still points at the old /writing/ routes`);
    const posts = JSON.parse(await readFile(path.join(ROOT, "src/generated/posts.json"), "utf8")).posts.filter((post) => post.locale === feed.locale);
    for (const post of posts) {
      const url = `${feed.locale === "en" ? "" : "/zh"}/blogs/${post.slug}/`;
      if (!text.includes(`<link>${"http://127.0.0.1:3000"}${url}</link>`) && !text.includes(`/blogs/${post.slug}/`)) {
        fail("feed", `${feed.path} is missing ${post.slug}`);
      }
    }
  }
  const posts = JSON.parse(await readFile(path.join(ROOT, "src/generated/posts.json"), "utf8")).posts;
  // The blog is intentionally allowed to be empty. Once any post is published,
  // the bilingual pair checks below apply.
  const slugs = new Set(posts.map((post) => post.slug));
  for (const slug of slugs) {
    for (const locale of ["en", "zh"]) {
      if (!posts.some((post) => post.locale === locale && post.slug === slug)) {
        fail("content", `missing ${locale} translation for ${slug}`);
      }
    }
  }
}

function chromiumArgs() {
  return ["--disable-dev-shm-usage", "--font-render-hinting=none"];
}

async function inspectPage(context, route) {
  const page = await context.newPage();
  const scope = `${context._yogiLabel} ${route}`;
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("requestfailed", (request) => {
    if (!request.url().startsWith("data:")) errors.push(`requestfailed: ${request.url()} (${request.failure()?.errorText})`);
  });

  await page.addInitScript(() => {
    window.__lcp = [];
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__lcp.push({
            time: Math.round(entry.startTime),
            size: entry.size,
            url: entry.url,
            element: entry.element?.tagName ?? null,
          });
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      // LCP observation is best-effort.
    }
  });

  let response;
  try {
    response = await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 45_000 });
  } catch (error) {
    errors.push(`navigation: ${error.message}`);
  }
  if (!response || response.status() !== 200) {
    fail(scope, `expected HTTP 200, got ${response?.status() ?? "no response"}`);
  }

  await page.evaluate(async () => {
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    let y = 0;
    while (y < document.documentElement.scrollHeight) {
      window.scrollTo(0, y);
      y += Math.max(window.innerHeight * 0.75, 400);
      await pause(55);
    }
    window.scrollTo(0, document.documentElement.scrollHeight);
    await pause(350);
    window.scrollTo(0, 0);
    await pause(200);
  });
  await page
    .waitForFunction(() => [...document.images].every((image) => image.complete), null, { timeout: 15_000 })
    .catch(() => errors.push("some images did not finish loading"));

  const data = await page.evaluate(() => {
    const images = [...document.images];
    return {
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "",
      h1Count: document.querySelectorAll("h1").length,
      headings: [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((heading) => Number(heading.tagName.slice(1))),
      lang: document.documentElement.lang,
      images: images.length,
      brokenImages: images.filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.currentSrc || image.src),
      missingAlt: images.filter((image) => !image.hasAttribute("alt")).map((image) => image.outerHTML.slice(0, 140)),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      fontsLoaded: [...document.fonts].filter((face) => face.status === "loaded").length,
      fontsFailed: [...document.fonts].filter((face) => face.status === "error").length,
      links: [...document.querySelectorAll("a[href]")].map((anchor) => anchor.getAttribute("href")),
      languageLinks: [...document.querySelectorAll("[data-language-switch]")].map((anchor) => ({
        locale: anchor.getAttribute("data-language-switch"),
        href: anchor.getAttribute("href"),
        current: anchor.getAttribute("aria-current"),
        label: (anchor.textContent ?? "").trim(),
      })),
      headerLanguageLinks: document.querySelectorAll(".site-header [data-language-switch]").length,
      mainLanguageLinks: document.querySelectorAll("main [data-language-switch]").length,
      lcp: window.__lcp?.at(-1) ?? null,
      transferKB: Math.round(performance.getEntriesByType("resource").reduce((total, entry) => total + (entry.transferSize || 0), 0) / 1024),
      imageKB: Math.round(performance.getEntriesByType("resource").filter((entry) => /\.(avif|webp|jpe?g|png|svg)($|\?)/.test(entry.name)).reduce((total, entry) => total + (entry.transferSize || 0), 0) / 1024),
      jsKB: Math.round(performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/_next/static/chunks/") && entry.name.endsWith(".js")).reduce((total, entry) => total + (entry.transferSize || 0), 0) / 1024),
      fontKB: Math.round(performance.getEntriesByType("resource").filter((entry) => /\.woff2?($|\?)/.test(entry.name)).reduce((total, entry) => total + (entry.transferSize || 0), 0) / 1024),
      domNodes: document.querySelectorAll("*").length,
    };
  });

  for (const error of errors) fail(scope, error);
  if (!data.title) fail(scope, "missing <title>");
  if (!data.description) fail(scope, "missing meta description");
  if (!data.canonical) fail(scope, "missing canonical URL");
  if (data.lang !== expectedLang(route)) fail(scope, `expected <html lang="${expectedLang(route)}">, found "${data.lang}"`);
  if (data.h1Count !== 1) fail(scope, `expected exactly one <h1>, found ${data.h1Count}`);
  if (data.brokenImages.length > 0) fail(scope, `broken images: ${data.brokenImages.slice(0, 3).join(", ")}`);
  if (data.missingAlt.length > 0) fail(scope, `images missing alt: ${data.missingAlt.slice(0, 2).join(" | ")}`);
  if (data.scrollWidth > data.innerWidth + 1) fail(scope, `horizontal overflow: scrollWidth ${data.scrollWidth} > viewport ${data.innerWidth}`);
  if (data.fontsFailed > 0) fail(scope, `${data.fontsFailed} font faces failed to load`);
  if (data.fontsLoaded < 2) fail(scope, `expected at least two loaded font faces, found ${data.fontsLoaded}`);

  // Only the blog is bilingual. On those pages the switch must point at the
  // same note in the other language; elsewhere it must be absent.
  const expectedLocale = isZhRoute(route) ? "zh" : "en";
  if (isBlogsRoute(route)) {
    if (data.languageLinks.length !== 2) fail(scope, `expected two language-switch links, found ${data.languageLinks.length}`);
    for (const locale of ["en", "zh"]) {
      const link = data.languageLinks.find((item) => item.locale === locale);
      if (!link) {
        fail(scope, `missing language-switch link for ${locale}`);
        continue;
      }
      let pathname = "";
      try {
        pathname = new URL(link.href, BASE).pathname;
      } catch {
        fail(scope, `invalid language-switch href: ${link.href}`);
      }
      if (pathname !== expectedLocaleHref(route, locale)) {
        fail(scope, `language switch for ${locale} points at ${pathname}, expected ${expectedLocaleHref(route, locale)}`);
      }
      if (!link.label) fail(scope, `language switch for ${locale} has no visible label`);
      if (locale === expectedLocale && link.current !== "page") fail(scope, `current language ${locale} is not marked aria-current="page"`);
      if (locale !== expectedLocale && link.current === "page") fail(scope, `inactive language ${locale} is marked as current`);
    }
  } else if (data.languageLinks.length !== 0) {
    fail(scope, `language switch should only appear on the blog, found ${data.languageLinks.length} link(s)`);
  }
  if (data.headerLanguageLinks !== 0) fail(scope, "language switch must not live in the top bar");
  if (isBlogsRoute(route)) {
    if (data.mainLanguageLinks !== 2) fail(scope, `expected the EN/中文 control inside the blog content, found ${data.mainLanguageLinks} link(s) in main`);
  } else if (data.mainLanguageLinks !== 0) {
    fail(scope, "language switch should only appear inside blog pages");
  }

  for (let index = 1; index < data.headings.length; index += 1) {
    if (data.headings[index] - data.headings[index - 1] > 1) {
      fail(scope, `heading level jumps from h${data.headings[index - 1]} to h${data.headings[index]}`);
      break;
    }
  }

  for (const href of data.links) {
    if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
    let url;
    try {
      url = new URL(href, `${BASE}/`);
    } catch {
      fail(scope, `invalid link href: ${href}`);
      continue;
    }
    if (url.origin !== new URL(BASE).origin) continue;
    const pathAndQuery = `${url.pathname}${url.search}`;
    if (!linkResults.has(pathAndQuery)) {
      const linkResponse = await fetch(`${BASE}${pathAndQuery}`, { redirect: "manual" });
      linkResults.set(pathAndQuery, linkResponse.status);
      if (linkResponse.status >= 400) fail(scope, `internal link ${pathAndQuery} returned ${linkResponse.status}`);
    }
  }

  await page.addScriptTag({ content: AXE_SOURCE });
  const axe = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
      },
    });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.slice(0, 4).map((node) => ({ target: node.target.join(" ") })),
    }));
  });
  for (const violation of axe) {
    fail(scope, `axe ${violation.impact ?? "unknown"} — ${violation.id}: ${violation.help} [${violation.nodes.map((node) => node.target).join(" | ")}]`);
  }

  const sampled = new Set([
    "/",
    "/photos/",
    "/blogs/",
    "/zh/blogs/",
  ]);
  if (sampled.has(route)) {
    lcpSamples.push({
      scope,
      route,
      lcp: data.lcp,
      transferKB: data.transferKB,
      imageKB: data.imageKB,
      jsKB: data.jsKB,
      fontKB: data.fontKB,
      domNodes: data.domNodes,
    });
  }

  return { page, data, scope };
}

async function checkLanguageSwitch(browser) {
  const pairs = new Map();
  for (const post of POST_MANIFEST.posts) {
    const pair = pairs.get(post.slug) ?? {};
    pair[post.locale] = post;
    pairs.set(post.slug, pair);
  }
  const pair = [...pairs.values()].find((entry) => entry.en && entry.zh);
  if (!pair) return;

  const slug = pair.en.slug;
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  const paths = [
    [`/blogs/${slug}/`, `/zh/blogs/${slug}/`, pair.en.title, pair.zh.title],
    [`/zh/blogs/${slug}/`, `/blogs/${slug}/`, pair.zh.title, pair.en.title],
  ];

  for (const [from, to, titleFrom, titleTo] of paths) {
    await page.goto(`${BASE}${from}`, { waitUntil: "networkidle" });
    const target = isZhRoute(from) ? "en" : "zh";
    const h1Before = await page.locator("h1").innerText();
    if (!h1Before.replace(/\s+/g, " ").includes(titleFrom)) fail("language switch", `${from} initial h1 did not match "${titleFrom}"`);
    await Promise.all([page.waitForURL((url) => url.pathname === to, { timeout: 15000 }), page.locator(`[data-language-switch="${target}"]`).click()]);
    await page.waitForLoadState("networkidle");
    const h1After = (await page.locator("h1").innerText()).replace(/\s+/g, " ");
    if (!h1After.includes(titleTo)) fail("language switch", `after switching ${from} -> ${to}, h1 was "${h1After}"`);
    if ((await page.locator("html").getAttribute("lang")) !== expectedLang(to)) fail("language switch", `${to} has the wrong html lang after switching`);
    if ((await page.locator(`[data-language-switch="${target}"]`).getAttribute("aria-current")) !== "page") fail("language switch", `${to} did not mark the active language after switching`);
  }
  for (const error of errors) fail("language switch", error);
  await context.close();
  console.log("Language switching: EN ↔ 中文 across the blog — checked");
}

async function checkNotFound(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  for (const route of ["/this-page-does-not-exist/", "/zh/this-page-does-not-exist/"]) {
    const page = await context.newPage();
    const response = await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
    if (response?.status() !== 404) fail("404", `${route}: expected 404, got ${response?.status()}`);
    if ((await page.locator("h1").count()) !== 1) fail("404", `${route}: expected one h1`);
    if ((await page.locator('a[href="/"]').count()) < 1) fail("404", `${route}: expected a link back to the home page`);
    if (POST_MANIFEST.posts.length > 0 && (await page.locator('a[href="/zh/blogs/"]').count()) < 1) {
      fail("404", `${route}: expected a link to the Chinese blog`);
    }
    await page.close();
  }
  await context.close();
}

async function checkBlogNavigation(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const hasPosts = POST_MANIFEST.posts.length > 0;
  for (const route of ["/", "/photos/"]) {
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
    const blogLinks = await page.locator('a[href="/blogs/"], a[href="/zh/blogs/"]').count();
    const rssLinks = await page.locator('footer a[href$="/feed.xml"]').count();
    if (!hasPosts && blogLinks > 0) fail("blog visibility", `${route}: blog links remain while no posts are published`);
    if (!hasPosts && rssLinks > 0) fail("blog visibility", `${route}: RSS link remains while no posts are published`);
    if (hasPosts && blogLinks === 0) fail("blog visibility", `${route}: blog navigation is missing with published posts`);
  }
  await context.close();
  console.log(`Blog navigation: ${hasPosts ? "shown for published posts" : "hidden while empty"} — checked`);
}

async function main() {
  const routes = await sitemapRoutes();
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: chromiumArgs() });

  console.log(`\nChecking ${routes.length} routes at ${BASE}\n`);
  await checkFeeds();

  const viewports = [
    { label: "desktop", width: 1440, height: 1000, isMobile: false },
    { label: "tablet", width: 820, height: 1024, isMobile: false },
    { label: "mobile", width: 390, height: 844, isMobile: true },
  ];

  for (const viewport of viewports) {
    console.log(`\n${viewport.label} · ${viewport.width}×${viewport.height}`);
    for (const route of routes) {
      // A fresh context per route means fonts, CSS, and images are really
      // fetched for each page; the transfer numbers below are not cache hits.
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
        isMobile: viewport.isMobile,
        hasTouch: viewport.isMobile,
        locale: route.startsWith("/zh/") ? "zh-CN" : "en-US",
        reducedMotion: "no-preference",
      });
      context._yogiLabel = viewport.label;
      try {
        const { page } = await inspectPage(context, route);
        console.log(`  ✓ ${route}`);
        await page.close();
      } finally {
        await context.close();
      }
    }
  }

  if (POST_MANIFEST.posts.length > 0) {
    await checkLanguageSwitch(browser);
  } else {
    console.log("Language switching: skipped (the blog has no published posts)");
  }
  await checkNotFound(browser);
  await checkBlogNavigation(browser);

  await browser.close();

  console.log("\nInternal links checked:", linkResults.size);
  console.log("\nPerformance samples (local server, uncompressed; relative comparisons only)");
  for (const sample of lcpSamples) {
    console.log(
      `  ${sample.scope.padEnd(58)} LCP ${String(sample.lcp?.time ?? "?").padStart(5)} ms  transfer ${String(sample.transferKB).padStart(4)} kB` +
        `  images ${String(sample.imageKB).padStart(4)} kB  js ${String(sample.jsKB).padStart(4)} kB  fonts ${String(sample.fontKB).padStart(3)} kB  DOM ${sample.domNodes}`,
    );
  }

  console.log(`\n${failures.length === 0 ? "✓" : "✗"} ${failures.length === 0 ? "All checks passed" : `${failures.length} check${failures.length === 1 ? "" : "s"} failed`}`);
  for (const failure of failures) console.log(`  ✗ ${failure}`);
  if (notes.length > 0) {
    console.log("\nLayout notes:");
    for (const note of notes) console.log(`  • ${note}`);
  }
  console.log("");
  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
