import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { readTheme, THEME_COOKIE } from "../lib/shell/preferences";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Autoverse admin", template: "%s · Autoverse admin" },
  // Staff only: never indexed, never followed.
  robots: { index: false, follow: false },
};

// Every admin page renders per request: the proxy's script policy carries a nonce made for that
// request, and Next can stamp it on its scripts only while rendering (lib/csp.ts).
export const dynamic = "force-dynamic";

// The admin is English and left-to-right (the admin spec; its approved designs are English).
// The theme (A3b): the person's choice from the top bar's toggle, read here so the first paint is
// already in it; with none, the device's (globals.css).
export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = readTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en" dir="ltr" data-theme={theme ?? undefined}>
      <body className="admin-page min-h-screen antialiased">{children}</body>
    </html>
  );
}
