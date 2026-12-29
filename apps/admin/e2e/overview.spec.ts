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
const alerts = (page: Page) => page.getByRole("region", { name: "Alerts" });
const activity = (page: Page) => page.getByRole("region", { name: "Recent activity" });
const reads = async () => (await requestLog()).filter((r) => r.path.includes("/rpc/admin_")).length;

test.beforeEach(async () => {
  await control("reset");
  await control("overview", { enabled: true });
  await control("cars", { mode: "figures" });
});

test("the journey: sign in, today's figures, a market, a refresh", async ({ page }) => {
  await signInFully(page, OPS);
  await expectShell(page, "Fixture ops, Operations");
  await expect(terms(page)).toHaveText([
    "Used today",
    "Leads today",
    "Opened today",
    "Sessions today",
  ]);
  await expect(figures(page).getByText("1,234")).toBeVisible();
  await expect(figures(page).getByText("2 models · 7-day average 280")).toBeVisible();
  await expect(page.getByText(/arrives in/)).toHaveCount(0);
  await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
  await expect(alerts(page).getByText("2 unread")).toBeVisible();
  await expect(activity(page).getByRole("row")).toHaveCount(4); // the head, and three areas ops reads
  await expect(activity(page).getByText("Deleted a brand")).toBeVisible();
  // No data yet: hidden, never an empty section (D11).
  for (const name of ["Pipeline snapshot", "Approvals queue"])
    await expect(page.getByText(name)).toHaveCount(0);

  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByText("where each car is sold couldn't be read")).toHaveCount(0);
  await expect(page.getByText("Only cars sold in QY.")).toBeVisible();
  await expect(figures(page).getByText("134")).toBeVisible();
  await expect(figures(page).getByText("1,234")).toHaveCount(0);

  // Nothing is read again until the button is pressed; then the page says what is true now.
  const before = await reads();
  await control("overview", { figures: "empty" });
  await page.waitForTimeout(1500);
  expect(await reads()).toBe(before);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(figures(page).getByText("No figures yet today").first()).toBeVisible();
  expect(await reads()).toBeGreaterThan(before);
});

test("names open the Catalogue only for who can open it, once it is switched on", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
  await expect(page.locator('main a[href^="/catalogue"]')).toHaveCount(0);
  await control("cars", { enabled: true });
  await page.reload();
  await expect(alerts(page).getByRole("link", { name: "Fixture One M1" })).toHaveAttribute(
    "href",
    /^\/catalogue\?car=/,
  );
  await expect(activity(page).getByRole("link", { name: "Fixture One · M1" })).toHaveAttribute(
    "href",
    /^\/catalogue\?car=/,
  );
  await page.context().clearCookies();
  await signInFully(page, staffEmail("finance"));
  await expect(activity(page).getByRole("row")).toHaveCount(2);
  await expect(page.locator('main a[href^="/catalogue"]')).toHaveCount(0);
});

test("a role gets only its own figures, in the response too", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  await expect(terms(page)).toHaveText(["Used today", "Opened today", "Sessions today"]);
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

test("alerts and activity follow the role: words withheld stay out of the response", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await expect(alerts(page).getByText("AWS spend has passed 80%")).toBeVisible();
  await expect(activity(page)).toBeVisible();
  const html = await page.content();
  for (const secret of ["812.40", "Fixture Old Hand", "read only · leads"])
    expect(html).not.toContain(secret);
  await page.context().clearCookies();
  await signInFully(page, staffEmail("finance"));
  await expect(activity(page)).toBeVisible();
  await expect(alerts(page)).toHaveCount(0);
  await page.context().clearCookies();
  await signInFully(page, staffEmail("superadmin"));
  await expect(alerts(page).getByText("USD 812.40")).toBeVisible();
  await expect(
    activity(page).getByRole("cell", { name: "Fixture Old Hand", exact: true }),
  ).toBeVisible();
});

test("without the database's functions neither section appears, and the figures work", async ({
  page,
}) => {
  await control("overview", { sections: "missing" });
  await signInFully(page, OPS);
  await expect(figures(page).getByText("1,234")).toBeVisible();
  await expect(page.getByText("Loading alerts and activity…")).toHaveCount(0);
  await expect(page.getByRole("region")).toHaveCount(1);
  await expect(page.getByText(/couldn't be loaded/)).toHaveCount(0);
});

test("the sections fail and load on their own, and say when there is nothing", async ({ page }) => {
  await control("overview", { sections: "down" });
  await signInFully(page, OPS);
  await expect(figures(page).getByText("1,234")).toBeVisible();
  await expect(alerts(page).getByText("Alerts couldn't be loaded.")).toBeVisible();
  await expect(activity(page).getByText("Recent activity couldn't be loaded.")).toBeVisible();
  await control("overview", { sections: "empty" });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(alerts(page).getByText("No alerts.")).toBeVisible();
  await expect(activity(page).getByText("No changes you can see yet.")).toBeVisible();
  await control("overview", { sections: "slow" });
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("Loading alerts and activity…")).toBeVisible();
  await expect(figures(page).getByText("1,234")).toBeVisible();
  await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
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
        await control("cars", { enabled: true });
        await signInFully(page, staffEmail("superadmin"));
        await expect(terms(page)).toHaveCount(4);
        await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
        const cards = await figures(page)
          .locator("dl")
          .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
        expect(new Set(cards).size).toBe(columns);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          // A name drawn for the phone isn't drawn on a desktop, and the other way round.
          small: [...document.querySelectorAll("main button, main a")].flatMap((el) => {
            const box = el.getBoundingClientRect();
            const shown = box.width > 0 && box.height > 0;
            return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
          }),
          moving: document.getAnimations().length,
        }));
        expect(layout).toEqual({ overflows: false, small: [], moving: 0 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
        await proof(page, `overview-${width}-${colorScheme}`);
      });
    });
  }
}
