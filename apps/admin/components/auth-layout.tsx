import type { ReactNode } from "react";
import { signInCopy } from "../lib/copy";

// The sign-in screens' layout, from the nearest approved sign-in design (the dashboard's): a dark
// side panel, a little under half the width, with the product's name at the top and one line as its
// headline; the form on the page surface, filling its column. Below `md` the panel becomes a band
// above the form (the design keeps the split at phone width and overflows; this doesn't). The
// design's brand logo and lines are sample content: the admin names only itself.

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="admin-brand-panel flex flex-col gap-6 px-6 py-6 md:w-[44%] md:shrink-0 md:p-12">
        <p className="text-lg font-semibold">{signInCopy.panelTitle}</p>
        <p className="hidden max-w-md text-3xl font-semibold leading-tight md:my-auto md:block">
          {signInCopy.panelLine}
        </p>
      </aside>
      <main className="flex flex-1 items-center px-6 py-10 md:px-10">
        <div className="flex w-full flex-col gap-5">{children}</div>
      </main>
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {subtitle ? <p className="admin-muted text-sm">{subtitle}</p> : null}
    </div>
  );
}
