import { expect, test } from "@playwright/test";
import { control, signInFully, staffEmail } from "./helpers";

// The filters on a phone: every list and date field as tall as a finger needs, drawn by us and not by the
// browser, inside the page, and big enough that Safari doesn't zoom in on it.

test.beforeEach(async () => {
  await control("reset");
  for (const page of [
    "cars",
    "clients",
    "finance",
    "changes-flag",
    "analytics",
    "ngen",
    "page-visits",
  ])
    await control(page, { enabled: true });
  await control("overview", { enabled: true, v2: true });
  await control("leads-flag", { enabled: true });
  await control("brochures", { enabled: true, v2: true });
});

const PHONE = [390, 844] as const;
const PATHS = [
  "/",
  "/leads",
  "/analytics?tab=ngen",
  "/analytics?from=2026-12-01&to=2026-12-20",
  "/brochures",
  "/catalogue",
  "/changes",
  "/finance",
];

for (const path of PATHS)
  test(`${path} on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: PHONE[0], height: PHONE[1] });
    await signInFully(page, staffEmail("superadmin"));
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    if (process.env.SHOTS)
      await page.screenshot({
        path: `${process.env.SHOTS}/${path.replace(/\W+/g, "-")}.png`,
        fullPage: false,
      });
    const fields = await page
      .locator('main select:visible, main input[type="date"]:visible')
      .evaluateAll((all) =>
        all.map((el) => {
          const [box, css] = [el.getBoundingClientRect(), getComputedStyle(el)];
          return {
            height: box.height,
            right: box.right,
            drawn: css.appearance,
            font: css.fontSize,
          };
        }),
      );
    expect(fields.length).toBeGreaterThan(0);
    for (const f of fields) {
      expect(f.height).toBeGreaterThanOrEqual(44);
      expect(f.right).toBeLessThanOrEqual(PHONE[0]);
      expect(f.drawn).toBe("none");
      expect(parseFloat(f.font)).toBeGreaterThanOrEqual(16);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  });
