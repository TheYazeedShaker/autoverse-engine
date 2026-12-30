// Analytics' "Our pages" in a real browser, against the built admin and the contract fake of PostHog: the
// groups, one set of queries for everyone, latest visits only for who reads leads, the flags, and the layout
// with axe. Answers are kept ten minutes in the built admin, so each test has a period of its own.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const VIEWER = staffEmail("read_only");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const asked = async () => (await requestLog()).filter((r) => r.path.includes("/query/")).length;
/** The count once the page has asked everything: a part of it can show while others are still being asked. */
const settled = async () => {
  let last = -1;
  await expect
    .poll(
      async () => {
        const [was, now] = [last, await asked()];
        last = now;
        return now > 0 && now === was;
      },
      { intervals: [500] },
    )
    .toBe(true);
  return last;
};
const at = (from: string, to: string, pages = "all") =>
  `/analytics?tab=visits&from=${from}&to=${to}&pages=${pages}`;

test.beforeEach(async () => {
  await control("reset");
  await control("analytics", { enabled: true });
  await control("page-visits", { enabled: true, ours: true });
});

test("the journey: all, then one group, with one set of queries", async ({ page }) => {
  await signInFully(page, VIEWER, "/analytics");
  await page
    .getByRole("navigation", { name: "Analytics parts" })
    .getByRole("link", { name: "Our pages" })
    .click();
  await expect(page).toHaveURL(/tab=visits/);
  await page.goto(at("2026-12-20", "2026-12-26"));
  const table = region(page, "Which pages bring them");
  await expect(table.getByRole("row", { name: /^Website/ })).toContainText("Not counted yet");
  await expect(table.getByRole("row", { name: /^Pricing/ })).toContainText("15 Dec, 18:03");
  const before = await settled();
  await table.getByRole("link", { name: "Company profile" }).click();
  await expect(page).toHaveURL(/pages=profile$/);
  await expect(page.getByText("Up 24% vs the previous 7 days").first()).toBeVisible();
  await expect(region(page, "How far they read").getByRole("listitem").first()).toContainText(
    "Cover",
  );
  expect(await asked()).toBe(before);
  // The period keeps the group.
  await page.getByRole("link", { name: "Last 7 days" }).click();
  await expect(page).toHaveURL(/period=7d.*pages=profile/);
});

test("latest visits: for who reads leads, and not asked for anybody else", async ({ page }) => {
  await signInFully(page, VIEWER);
  await page.goto(at("2026-12-19", "2026-12-26", "profile"));
  await expect(region(page, "Countries")).toBeVisible();
  await expect(page.getByText("Latest visits")).toHaveCount(0);
  const before = await settled();
  await page.context().clearCookies();
  await signInFully(page, staffEmail("sales"));
  await page.goto(at("2026-12-19", "2026-12-26", "profile"));
  await expect(region(page, "Latest visits").getByRole("row")).toHaveCount(3);
  await expect(region(page, "Latest visits")).toContainText("To the end");
  expect(await settled()).toBe(before + 1);
});

test("a car's link opens its brochures, and what can't be split says so", async ({ page }) => {
  await control("cars", { enabled: true, mode: "figures" });
  await signInFully(page, VIEWER);
  await page.goto(at("2026-12-20", "2026-12-26", "brochures"));
  const href = await region(page, "Brochures")
    .getByRole("link", { name: "ALPHA 1" })
    .getAttribute("href");
  const car = new URL(href!, "http://x").searchParams.get("car");
  await page.goto(`/analytics?tab=visits&from=2026-12-20&to=2026-12-26&car=${car}`);
  await expect(page.getByRole("link", { name: "Digital brochures" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(region(page, "Brochures").getByRole("row")).toHaveCount(3);
  // The figures are the car's too, not only the list.
  await expect(region(page, "Digital brochures")).toContainText("210");
});

test("one brand and one market of the brochures and the showroom", async ({ page }) => {
  await control("cars", { enabled: true, mode: "figures" });
  await control("brochures", { enabled: true });
  await signInFully(page, staffEmail("sales"));
  await page.goto(at("2026-12-18", "2026-12-26", "brochures"));
  const figures = region(page, "Digital brochures");
  await expect(figures).toContainText("340");
  const [brand, market] = ["Brand", "Market"].map((name) =>
    page.getByRole("main").getByRole("combobox", { name, exact: true }),
  );
  await brand!.selectOption("FXA QX");
  await expect(page).toHaveURL(/brand=fxa&market=all/);
  await expect(figures).toContainText("210");
  await expect(region(page, "Brochures").getByRole("link", { name: /BETA/i })).toHaveCount(0);
  await expect(page.getByText("Some visits here don't say their brand")).toBeVisible();
  await market!.selectOption("QX");
  await expect(page).toHaveURL(/brand=fxa&market=QX/);
  await expect(figures).toContainText("210");
  // Another period and another group keep them; the showroom's one brand is there to be seen.
  await page.getByRole("link", { name: "Last 7 days" }).click();
  await expect(page).toHaveURL(/period=7d.*brand=fxa.*market=QX/);
  await page.goto(at("2026-12-18", "2026-12-26", "showroom") + "&market=QX");
  await expect(brand!.getByRole("option")).toHaveText(["Every brand", "FXA QX"]);
  await expect(page.getByText("Nobody opened these pages in this period, for what")).toBeVisible();
  await page.getByRole("link", { name: "Show every market" }).click();
  await expect(region(page, "Showroom").first()).toContainText("500");
});

test("not counted, not recorded yet, and switched off", async ({ page }) => {
  await signInFully(page, VIEWER);
  await page.goto(at("2026-12-20", "2026-12-26", "website"));
  await expect(page.getByText("Not counted yet: these pages don't send")).toBeVisible();
  await page.goto(at("2026-12-01", "2026-12-08", "brochures"));
  await expect(page.getByText("counted since 9 Dec 2026.")).toBeVisible();
  await control("page-visits", { ours: false });
  await page.goto(at("2026-12-20", "2026-12-26"));
  await expect(page.getByRole("link", { name: "Brochures and showroom" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Our pages" })).toHaveCount(0);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("everything fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, staffEmail("sales"));
        for (const pages of ["all", "profile", "brochures", "showroom&market=QX"]) {
          await page.goto(at("2026-12-20", "2026-12-26", pages));
          await expect(
            pages.includes("market")
              ? page.getByRole("link", { name: "Show every market" })
              : region(page, "Countries"),
          ).toBeVisible();
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main button, main a, main summary")].flatMap(
              (el) => {
                const box = el.getBoundingClientRect();
                return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
              },
            ),
          }));
          expect(layout, pages).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(violations.map((v) => v.id)).toEqual([]);
          await proof(page, `our-pages-${pages.split("&")[0]}-${width}-${colorScheme}`);
        }
      });
    });
  }
}
