// A6's Overview in a real browser, against the built admin and the contract fake: the figures, a role
// with fewer, the kill path, a refresh, the failure and empty states, the layout at 390, 768 and
// 1440 px, and axe in both themes. Fixture figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FIXTURE_LEAD_NAME } from "./fake-stack/fixtures.mjs";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OPS = staffEmail("ops");
const figures = (page: Page) => page.getByRole("region", { name: "Today's figures" });
const terms = (page: Page) => figures(page).getByRole("term");
const reads = async () => (await requestLog()).filter((r) => r.path.includes("/rpc/admin_")).length;

test.beforeEach(async () => {
  await control("reset");
  await control("overview", { enabled: true });
});

test("the journey: sign in, today's figures, a market, a refresh", async ({ page }) => {
  await signInFully(page, OPS);
  await expectShell(page, "Fixture ops, Operations");
  await expect(terms(page)).toHaveText([
    "Opened today",
    "Used today",
    "Leads today",
    "Sessions today",
  ]);
  await expect(figures(page).getByText("1,234")).toBeVisible();
  await expect(figures(page).getByText("2 brands · 7-day average 1,000")).toBeVisible();
  await expect(page.getByText(/arrives in/)).toHaveCount(0);
  // Not built or not readable yet: hidden, never an empty section (D11).
  for (const name of ["Pipeline snapshot", "Approvals queue", "Alerts", "Recent activity"])
    await expect(page.getByText(name)).toHaveCount(0);

  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByText("These figures cover every market.")).toBeVisible();

  // Nothing is read again until the button is pressed; then the page says what is true now.
  const before = await reads();
  await control("overview", { figures: "empty" });
  await page.waitForTimeout(1500);
  expect(await reads()).toBe(before);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(figures(page).getByText("No figures yet today").first()).toBeVisible();
  expect(await reads()).toBeGreaterThan(before);
});

test("a role gets only its own figures, in the response too", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  await expect(terms(page)).toHaveText(["Opened today", "Used today", "Sessions today"]);
  expect(await page.content()).not.toContain("Leads today");
  expect((await requestLog()).some((r) => r.path.endsWith("/admin_legacy_leads"))).toBe(false);
});

test("a role with none is told so, and no lead's name ever reaches a page", async ({ page }) => {
  await signInFully(page, staffEmail("hr"));
  await expect(page.getByText("Your role has no figures on this page.")).toBeVisible();
  await page.context().clearCookies();
  await signInFully(page, OPS);
  await expect(terms(page)).toHaveCount(4);
  expect(await page.content()).not.toContain(FIXTURE_LEAD_NAME);
});

test("figures that fail say so, and a refresh brings them back", async ({ page }) => {
  await control("overview", { figures: "down" });
  await signInFully(page, OPS);
  await expect(page.getByText("Some figures couldn't be loaded.")).toBeVisible();
  await expect(figures(page).getByText("Couldn't be loaded")).toHaveCount(4);
  await proof(page, "overview-1280-failed");
  await control("overview", { figures: "normal" });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(figures(page).getByText("1,234")).toBeVisible();
});

test("while the figures load, the page is there and says so", async ({ page }) => {
  await signInFully(page, OPS);
  await expect(terms(page)).toHaveCount(4);
  await control("overview", { figures: "slow" });
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("Loading today's figures…")).toBeAttached();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Overview");
  await proof(page, "overview-1280-loading");
  await expect(terms(page)).toHaveCount(4);
  await expect(page.getByText("Loading today's figures…")).toHaveCount(0);
});

test("the kill path: admin_overview off, the home is the shell with its one line", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await expect(terms(page)).toHaveCount(4);
  await control("overview", { enabled: false });
  const before = await reads();
  await page.reload();
  await expectShell(page, "Fixture ops, Operations");
  await expect(page.getByText("Overview arrives in A6.")).toBeVisible();
  await expect(figures(page)).toHaveCount(0);
  expect(await reads()).toBe(before);
});

for (const [width, height, columns] of [
  [390, 844, 1],
  [768, 1024, 2],
  [1440, 900, 4],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("the cards fit, targets are 44 px, axe finds nothing, nothing moves", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OPS);
        await expect(terms(page)).toHaveCount(4);
        const cards = await figures(page)
          .locator("dl")
          .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
        expect(new Set(cards).size).toBe(columns);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [...document.querySelectorAll("main button")].filter((el) => {
            const box = el.getBoundingClientRect();
            return box.width < 44 || box.height < 44;
          }).length,
          moving: document.getAnimations().length,
        }));
        expect(layout).toEqual({ overflows: false, small: 0, moving: 0 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
        await proof(page, `overview-${width}-${colorScheme}`);
      });
    });
  }
}
