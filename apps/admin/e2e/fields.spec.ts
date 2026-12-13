// The admin's text fields in both themes, measured in the browser: the fill, value ink and
// placeholder ink are the theme's panel, ink and muted ink (--av-field, globals.css), the value and
// the placeholder clear AA (4.5:1) on the fill, the edge and the focus ring clear 3:1 against the
// page, and the ring is 2 px with a 2 px gap. Each measurement is printed for the PR's proof.
import { adminTheme, borderWidth } from "@autoverse/tokens";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_PORT } from "../playwright.config";
import { control, passwordStep, signInFully, staffEmail } from "./helpers";

const OPS = staffEmail("ops");

type Rgba = [number, number, number, number];

function parse(color: string): Rgba {
  const m = /rgba?\(([^)]+)\)/.exec(color);
  if (!m) throw new Error(`not an rgb colour: ${color}`);
  const [r, g, b, a = "1"] = m[1]!.split(/[\s,/]+/).filter(Boolean);
  return [Number(r), Number(g), Number(b), Number(a)];
}

function hex(hexColor: string): Rgba {
  const h = hexColor.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

const same = (a: Rgba, b: Rgba) => a.slice(0, 3).join() === b.slice(0, 3).join() && a[3] === 1;

interface Field {
  screen: string;
  open: (page: Page) => Promise<void>;
  label: string;
}

const FIELDS: Field[] = [
  { screen: "sign-in", open: (p) => p.goto("/sign-in").then(() => {}), label: "Email" },
  { screen: "sign-in", open: (p) => p.goto("/sign-in").then(() => {}), label: "Password" },
  { screen: "forgot", open: (p) => p.goto("/sign-in/forgot").then(() => {}), label: "Email" },
  { screen: "link", open: (p) => p.goto("/sign-in/link").then(() => {}), label: "Email" },
  { screen: "code", open: (p) => passwordStep(p, OPS), label: "Six-digit code" },
  {
    screen: "set password",
    open: async (p) => {
      await signInFully(p, OPS);
      await p.goto("/set-password");
    },
    label: "New password",
  },
];

test.beforeEach(async () => {
  await control("reset");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    const theme = adminTheme[scheme];

    for (const field of FIELDS) {
      test(`${field.screen}: ${field.label}`, async ({ page }) => {
        await field.open(page);
        const input = page.getByRole("textbox", { name: field.label, exact: true }).or(
          // A password input has no textbox role.
          page.getByLabel(field.label, { exact: true }),
        );
        await input.first().focus();
        const m = await input.first().evaluate((el) => {
          const s = getComputedStyle(el);
          // Chromium's getComputedStyle has no ::placeholder; resolve the placeholder's token
          // where the field is instead, and check the field uses it.
          const probe = document.createElement("span");
          probe.style.color = "var(--av-on-field-muted)";
          el.parentElement!.append(probe);
          const placeholder = getComputedStyle(probe).color;
          probe.remove();
          return {
            page: getComputedStyle(document.body).backgroundColor,
            fill: s.backgroundColor,
            ink: s.color,
            placeholder,
            placeholderClass: el.classList.contains("placeholder:text-on-field-muted"),
            border: s.borderTopColor,
            borderWidth: s.borderTopWidth,
            outline: s.outlineColor,
            outlineStyle: s.outlineStyle,
            outlineWidth: s.outlineWidth,
            outlineOffset: s.outlineOffset,
            shadow: s.boxShadow,
          };
        });

        // The ring is the focused field's outline, drawn 2 px out: the gap between it and the edge
        // is the page. No box-shadow ring (a transparent Tailwind ring-offset paints nothing).
        const ring = m.outlineStyle === "solid" ? parse(m.outline) : null;
        const pageBg = parse(m.page);
        const fill = parse(m.fill);
        const values = {
          fill: m.fill,
          "value ink on fill": ratio(parse(m.ink), fill),
          "placeholder on fill": ratio(parse(m.placeholder), fill),
          "edge on page": ratio(parse(m.border), pageBg),
          "edge on fill": ratio(parse(m.border), fill),
          "ring on page": ring ? ratio(ring, pageBg) : 0,
          "ring on fill": ring ? ratio(ring, fill) : 0,
          "ring width": parseFloat(m.outlineWidth),
          "ring gap": parseFloat(m.outlineOffset),
        };
        process.stdout.write(
          `[fields] ${scheme} · ${field.screen} · ${field.label} ${JSON.stringify(values)}\n`,
        );

        // The theme's tokens, exactly.
        expect(same(fill, hex(theme.panel)), `fill ${m.fill}`).toBe(true);
        expect(same(parse(m.ink), hex(theme.ink)), `ink ${m.ink}`).toBe(true);
        expect(m.placeholderClass, "the field's placeholder uses --av-on-field-muted").toBe(true);
        expect(same(parse(m.placeholder), hex(theme.inkMuted)), `placeholder`).toBe(true);
        expect(same(parse(m.border), hex(theme.inkMuted)), `edge ${m.border}`).toBe(true);
        expect(ring && same(ring, hex(theme.focus)), `ring ${m.outline}`).toBe(true);
        expect(m.shadow, "no box-shadow ring").toBe("none");
        // WCAG: text 4.5:1, the edge and the ring 3:1.
        expect(values["value ink on fill"]).toBeGreaterThanOrEqual(4.5);
        expect(values["placeholder on fill"]).toBeGreaterThanOrEqual(4.5);
        expect(values["edge on page"]).toBeGreaterThanOrEqual(3);
        expect(values["ring on page"]).toBeGreaterThanOrEqual(3);
        // 2 px, 2 px away.
        expect(parseFloat(m.borderWidth)).toBe(borderWidth.hairline);
        expect(values["ring width"]).toBe(2);
        expect(values["ring gap"]).toBe(2);
      });
    }
  });
}

test("the theme chosen in the top bar wins over the device's", async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await context.addCookies([
    { name: "admin_theme", value: "dark", url: `http://localhost:${ADMIN_PORT}` },
  ]);
  await page.goto("/sign-in");
  const fill = await page
    .getByRole("textbox", { name: "Email", exact: true })
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(same(parse(fill), hex(adminTheme.dark.panel)), fill).toBe(true);
});
