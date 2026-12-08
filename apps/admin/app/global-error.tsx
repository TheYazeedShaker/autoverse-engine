"use client";

import { statusCopy } from "../lib/copy";
import "./globals.css";

// The last resort, when the root layout itself fails: the same sentence and button, in its own
// document (the layout and its styles may be what broke, so the stylesheet is imported here).
export default function GlobalError() {
  const copy = statusCopy.wentWrong;
  return (
    <html lang="en" dir="ltr">
      <body className="admin-page min-h-screen">
        <main className="flex min-h-screen items-center justify-center px-6 py-12">
          <div className="admin-card flex w-full max-w-md flex-col items-start gap-6 rounded-lg p-8">
            <h1 className="text-xl font-semibold leading-snug">{copy.sentence}</h1>
            <a className="admin-link" href="/">
              {copy.action}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
