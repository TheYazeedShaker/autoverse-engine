import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AA, contrastRatio } from "./contrast";
import { adminShell, adminSidebar, adminTheme, text, type AdminTheme } from "./tokens";

// The admin's two themes (A3b): every text pair clears AA in both, the focus ring clears 3:1, the
// sidebar's states keep their ink, and tokens.css resolves to the same values as tokens.ts in each
// scheme (light-dark() picks the first value under a light color-scheme, the second under dark).

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const declarations = new Map<string, string>();
for (const m of css.matchAll(/(--av-[\w-]+)\s*:\s*([^;]+);/g)) {
  declarations.set(m[1]!, m[2]!.replace(/\s+/g, " ").trim());
}

type Scheme = "light" | "dark";

/** A CSS value down to hex, under a color-scheme: follows var() chains and picks light-dark()'s side. */
function resolve(value: string, scheme: Scheme, seen = new Set<string>()): string {
  const v = value.trim();
  if (v.startsWith("#")) return v.toUpperCase();
  const pair = /^light-dark\(\s*(var\([^)]+\))\s*,\s*(var\([^)]+\))\s*\)$/.exec(v);
  if (pair) return resolve(scheme === "light" ? pair[1]! : pair[2]!, scheme, seen);
  const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(v);
  if (ref) {
    const name = ref[1]!;
    if (seen.has(name)) throw new Error(`cyclic var: ${name}`);
    seen.add(name);
    const next = declarations.get(name);
    if (!next) throw new Error(`unresolved var: ${name}`);
    return resolve(next, scheme, seen);
  }
  throw new Error(`not a colour: ${value}`);
}

const cssVar = (role: string, scheme: Scheme) =>
  resolve(`var(--av-admin-${role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)})`, scheme);

// The text each background carries (all AA normal, 4.5:1).
const TEXT_PAIRS: [keyof AdminTheme, (keyof AdminTheme)[]][] = [
  ["page", ["ink", "inkMuted", "error", "success", "warning", "info"]],
  ["panel", ["ink", "inkMuted", "error", "success", "warning", "info"]],
  ["well", ["ink", "inkMuted"]],
  ["errorBg", ["error", "ink"]],
  ["successBg", ["success", "ink"]],
  ["warningBg", ["warning", "ink"]],
  ["infoBg", ["info", "ink"]],
];

describe.each(["light", "dark"] as const)("the admin's %s theme", (scheme) => {
  const theme = adminTheme[scheme];

  it.each(TEXT_PAIRS.flatMap(([bg, fgs]) => fgs.map((fg) => [fg, bg] as const)))(
    "%s on %s meets AA",
    (fg, bg) => {
      const ratio = contrastRatio(theme[fg], theme[bg]);
      expect(ratio, `${fg} ${theme[fg]} on ${bg} ${theme[bg]}`).toBeGreaterThanOrEqual(AA.normal);
    },
  );

  it.each(["page", "panel", "well"] as const)("the focus ring clears 3:1 on the %s", (bg) => {
    expect(contrastRatio(theme.focus, theme[bg])).toBeGreaterThanOrEqual(AA.large);
  });

  // A text field (apps/admin globals.css maps --av-field to these): the panel fill, ink value,
  // muted-ink placeholder, and a muted-ink edge against the page and the panel it may sit on.
  it("a text field's value and placeholder meet AA on its fill, and its edge clears 3:1", () => {
    expect(contrastRatio(theme.ink, theme.panel)).toBeGreaterThanOrEqual(AA.normal);
    expect(contrastRatio(theme.inkMuted, theme.panel)).toBeGreaterThanOrEqual(AA.normal);
    for (const bg of [theme.page, theme.panel]) {
      expect(contrastRatio(theme.inkMuted, bg)).toBeGreaterThanOrEqual(AA.large);
      expect(contrastRatio(theme.focus, bg)).toBeGreaterThanOrEqual(AA.large);
    }
  });

  it.each(Object.keys(theme) as (keyof AdminTheme)[])(
    "tokens.css resolves --av-admin-%s to tokens.ts's value",
    (role) => {
      expect(cssVar(role, scheme)).toBe(theme[role].toUpperCase());
    },
  );
});

describe("the admin sidebar (dark in both themes)", () => {
  it.each([
    ["bg", ["ink", "inkMuted"]],
    ["hover", ["ink", "inkMuted"]],
    ["active", ["ink", "inkMuted"]],
  ] as const)("its ink meets AA on the %s state", (bg, fgs) => {
    for (const fg of fgs) {
      expect(contrastRatio(adminSidebar[fg], adminSidebar[bg])).toBeGreaterThanOrEqual(AA.normal);
    }
  });

  it("matches tokens.css in both schemes (it never follows the theme)", () => {
    for (const scheme of ["light", "dark"] as const) {
      expect(resolve("var(--av-surface-admin-sidebar)", scheme)).toBe(adminSidebar.bg);
      expect(resolve("var(--av-admin-sidebar-hover)", scheme)).toBe(adminSidebar.hover);
      expect(resolve("var(--av-admin-sidebar-active)", scheme)).toBe(adminSidebar.active);
      expect(resolve("var(--av-admin-sidebar-line)", scheme)).toBe(adminSidebar.line);
    }
  });
});

describe("the admin shell's sizes and type", () => {
  it("match in CSS and TS", () => {
    expect(declarations.get("--av-admin-sidebar-width")).toBe(`${adminShell.sidebar}px`);
    expect(declarations.get("--av-admin-sidebar-collapsed")).toBe(
      `${adminShell.sidebarCollapsed}px`,
    );
    expect(declarations.get("--av-admin-topbar-height")).toBe(`${adminShell.topBar}px`);
    expect(declarations.get("--av-text-dense")).toBe(text.dense);
  });

  it("leave room for a 44 px control in the collapsed sidebar and the top bar", () => {
    expect(adminShell.sidebarCollapsed).toBeGreaterThanOrEqual(44 + 2 * 12);
    expect(adminShell.topBar).toBeGreaterThanOrEqual(44 + 2 * 8);
  });
});
