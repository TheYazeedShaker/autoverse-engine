import { headers } from "next/headers";
import type { ReactNode } from "react";
import { dirOf, LANG_HEADER, langFrom } from "../lib/showroom/lang";
import "./globals.css";

// Kept out of search engines: no brand has agreed to be listed yet (the showroom plan). The page a brand
// does agree to will say so itself.
export const metadata = { title: "Consumer", robots: { index: false, follow: false } };

// `<html lang dir>` follows the page language (spec §8), which proxy.ts passes in a request header.
export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = langFrom((await headers()).get(LANG_HEADER));
  return (
    // suppressHydrationWarning (this element only): the intro curtain's inline script marks
    // <html data-intro-seen> before hydration (slice 8, IntroCurtain).
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
