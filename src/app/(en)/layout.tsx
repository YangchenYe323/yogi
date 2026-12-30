import type { Metadata } from "next";
import "@fontsource-variable/newsreader/wght.css";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/dm-sans/wght.css";
import "../globals.css";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getDictionary, htmlLang } from "@/i18n";
import { rootMetadata } from "@/lib/seo";

export const metadata: Metadata = rootMetadata("en");

export default function EnglishRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const dict = getDictionary("en");

  return (
    <html lang={htmlLang.en} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <div id="top" />
        <a className="skip-link" href="#main">
          {dict.common.skip}
        </a>
        <SiteHeader locale="en" />
        <main id="main">{children}</main>
        <SiteFooter locale="en" />
      </body>
    </html>
  );
}
