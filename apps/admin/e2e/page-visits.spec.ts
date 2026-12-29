// The Analytics page's second tab in a real browser, against the built admin and the contract fake of
// PostHog's query API: the figures, one set of queries for everyone, the days before the recording, not
// connected, the flag, a failure, and the layout with axe. Answers are kept ten minutes in the built admin,
// so each test asks for a period of its own.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_NO_GOOGLE_PORT } from "../playwright.config";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const VIEWER = staffEmail("read_only");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const asked = async () => (await requestLog()).filter((r) => r.path.includes("/query/")).length;
const at = (from: string, to: string) => `/analytics?tab=visits&from=${from}&to=${to}`;

test.beforeEach(async () => {
  await control("reset");
  await control("analytics", { enabled: true });
  await control("page-visits", { enabled: true });
});

test("the journey: the second tab, its figures, and one set of queries however often it opens", async ({
  page,
}) => {
  await signInFully(page, VIEWER, "/analytics");
  const tabs = page.getByRole("navigation", { name: "Analytics parts" });
  await tabs.getByRole("link", { name: "Brochures and showroom" }).click();
  await expect(page).toHaveURL(/tab=visits/);
  await page.goto(at("2026-12-20", "2026-12-26"));
  const figures = region(page, "Page visits for the period");
  await expect(figures.getByRole("term")).toHaveText([
    "Brochure visits",
    "Brochure visitors",
    "Showroom visits",
    "Showroom visitors",
  ]);
  await expect(figures.getByText("Up 36% vs the previous 7 days")).toHaveCount(2);
  await expect(page.getByText("Nmesis's own visits are counted too")).toBeVisible();
  await expect(region(page, "Brochures").getByRole("row")).toHaveCount(5);
  await expect(region(page, "Buttons clicked").getByText("A phone call").first()).toBeAttached();
  const html = await page.content();
  for (const secret of ["phx_", "000000000041", "Fixture+Person"])
    expect(html).not.toContain(secret);

  const before = await asked();
  await page.reload();
  await expect(figures).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.waitForTimeout(1000);
  await expect(figures).toBeVisible();
  expect(await asked()).toBe(before);

  // The period follows to the other tab and back.
  await tabs.getByRole("link", { name: "Configurators" }).click();
  await expect(page).toHaveURL(/from=2026-12-20&to=2026-12-26$/);
  await expect(region(page, "Most used models")).toBeVisible();
});

test("a market keeps its own cars' pages, and says what can't be split", async ({ page }) => {
  await control("cars", { enabled: true, mode: "figures" });
  await signInFully(page, VIEWER);
  await page.goto(at("2026-12-20", "2026-12-26"));
  const brochures = region(page, "Brochures");
  await expect(brochures.getByRole("link", { name: "ALPHA 1" })).toHaveAttribute(
    "href",
    /^\/catalogue\?car=/,
  );
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByText("Only cars sold in QY.")).toBeVisible();
  await expect(brochures.getByRole("row")).toHaveCount(2);
  await expect(brochures.getByText("Beta 9")).toBeVisible();
  await expect(region(page, "Showroom site").getByText("Gamma 1")).toBeVisible();
  await expect(page.getByText("These four cover every car and market")).toBeVisible();
  await expect(region(page, "Countries").getByText("every car and market")).toBeVisible();
  await proof(page, "visits-market");
});

test("days before the recording are not recorded, and PostHog isn't asked", async ({ page }) => {
  await signInFully(page, VIEWER);
  await page.goto(at("2026-11-20", "2026-12-08"));
  await expect(page.getByText("Not recorded: these pages have been counted since")).toBeVisible();
  expect(await asked()).toBe(0);
  await page.goto(at("2026-12-05", "2026-12-12"));
  await expect(page.getByText("so this period is not complete")).toBeVisible();
  await expect(page.getByText(/No full comparison/)).toHaveCount(4);
});

test("nobody visited", async ({ page }) => {
  await control("page-visits", { mode: "empty" });
  await signInFully(page, VIEWER);
  await page.goto(at("2026-12-21", "2026-12-22"));
  await expect(page.getByText("Nobody visited these pages in this period.")).toBeVisible();
});

test("the kill path: admin_page_visits off, no tabs, and PostHog isn't asked", async ({ page }) => {
  await control("page-visits", { enabled: false });
  await signInFully(page, VIEWER);
  await page.goto(at("2026-12-20", "2026-12-26"));
  await expect(region(page, "Most used models")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Analytics parts" })).toHaveCount(0);
  expect(await asked()).toBe(0);
});

test.describe("without the key", () => {
  test.use({ baseURL: `http://localhost:${ADMIN_NO_GOOGLE_PORT}` });
  test("the tab says it isn't connected yet", async ({ page }) => {
    await signInFully(page, VIEWER);
    await page.goto(at("2026-12-20", "2026-12-26"));
    await expect(page.getByText("Page visits aren't connected yet.")).toBeVisible();
    expect(await asked()).toBe(0);
  });
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("everything fits, targets are 44 px, axe finds nothing, nothing moves", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, VIEWER);
        await page.goto(at("2026-12-20", "2026-12-26"));
        await expect(region(page, "Countries")).toBeVisible();
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [...document.querySelectorAll("main button, main a, main summary")].flatMap(
            (el) => {
              const box = el.getBoundingClientRect();
              return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            },
          ),
          moving: document.getAnimations().length,
        }));
        expect(layout).toEqual({ overflows: false, small: [], moving: 0 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
        await proof(page, `visits-${width}-${colorScheme}`);
      });
    });
  }
}

// Last: after a failure the admin leaves PostHog alone for a minute.
test("a failure says so, and pressing Refresh doesn't ask again at once", async ({ page }) => {
  await control("page-visits", { mode: "down" });
  await signInFully(page, VIEWER);
  await page.goto(at("2026-12-23", "2026-12-24"));
  await expect(page.getByText("Page visits couldn't be loaded.")).toBeVisible();
  const before = await asked();
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.waitForTimeout(1000);
  expect(await asked()).toBe(before);
});
