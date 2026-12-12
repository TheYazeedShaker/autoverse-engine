"use client";

import { shellCopy } from "../../lib/copy";
import { THEME_COOKIE } from "../../lib/shell/preferences";
import { writePreference } from "./preference-cookie";

// The theme toggle (the approved design's "Dark" / "Light" pill): it names the theme it switches to.
// The theme is <html data-theme>, which sets color-scheme for every admin token (globals.css); the
// cookie keeps the choice, and the root layout reads it so the next page is drawn in it from the start.
// With no choice yet the theme follows the device, so the label is chosen in CSS (admin-when-*), never
// guessed on the server. On a phone it is the dot alone (its name stays), so the top bar fits 390 px.
export function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={() => {
        const root = document.documentElement;
        const current =
          root.dataset.theme ??
          (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
        const next = current === "dark" ? "light" : "dark";
        root.dataset.theme = next;
        writePreference(THEME_COOKIE, next);
      }}
      className={[
        "border-admin-line-strong text-admin-ink-muted hover:text-admin-ink",
        "flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border px-3 text-xs max-sm:px-0",
        "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
        "transition-colors motion-reduce:transition-none",
      ].join(" ")}
    >
      <span aria-hidden="true" className="admin-theme-dot size-2.5 rounded-full border-2" />
      <span className="admin-when-light max-sm:sr-only">
        {shellCopy.toDark}
        <span className="sr-only">{shellCopy.themeSuffix}</span>
      </span>
      <span className="admin-when-dark max-sm:sr-only">
        {shellCopy.toLight}
        <span className="sr-only">{shellCopy.themeSuffix}</span>
      </span>
    </button>
  );
}
