import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Autoverse admin", template: "%s · Autoverse admin" },
  // Staff only: never indexed, never followed.
  robots: { index: false, follow: false },
};

// The admin is English and left-to-right (the admin spec; its approved designs are English).
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body className="admin-page min-h-screen antialiased">{children}</body>
    </html>
  );
}
