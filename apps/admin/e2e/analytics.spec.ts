// A19b's Analytics page in a real browser, against the built admin and the contract fake: the figures, a
// period, one brand, a refresh, roles, the kill path, the failed and empty states, and the layout with
// axe at 390, 768 and 1440 px in both themes. Fixture brands and figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const VIEWER = staffEmail("read_only");
const OPS = staffEmail("ops");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const figures = (page: Page) => region(page, "Figures for the period");
const reads = async () => (await requestLog()).filter((r) => r.path.includes("/rpc/admin_")).length;
const loaded = (page: Page) => expect(region(page, "Most used models")).toBeVisible();

test.beforeEach(async () => {
  await control("reset");
  await control("analytics", { enabled: true });
});

test("the journey: the figures, a period, one brand and back, other dates, a refresh", async ({
  page,
}) => {
  await signInFully(page, VIEWER, "/analytics");
  await expectShell(page, "Fixture read only, Viewer", "Analytics");
  await loaded(page);
  await expect(figures(page).getByRole("term")).toHaveText([
    "Sessions",
    "Opened",
    "Seen",
    "Used",
    "Time spent",
  ]);
  await expect(page.getByText("Days are UTC.")).toBeVisible();
  await expect(figures(page).getByText(/^(Up|Down) \d+% vs the previous 30 days$/)).toHaveCount(3);
  await expect(region(page, "When they come").getByText("Busiest: Thursday at 9 pm")).toBeVisible();
  // What the design draws and nothing records stays out (D11).
  for (const name of ["Campaign", "Arabic", "Compare sessions", "lead"])
    await expect(page.getByRole("main").getByText(name)).toHaveCount(0);

  // The chart: another measure, and a day's number on pointing at it.
  const chart = region(page, "Day by day");
  await chart.getByRole("button", { name: "Used" }).click();
  await expect(chart.getByRole("img", { name: /^Used per day/ })).toBeVisible();
  await chart.getByRole("img").hover();
  await expect(chart.getByText(/^\d+ \w+: [\d,]+/)).toBeVisible();
  await chart.getByText("Show as a table").click();
  await expect(chart.getByRole("table").getByRole("row")).toHaveCount(31);

  // All the models, then one brand: its own figures, and its own hours.
  const models = region(page, "Most used models");
  await expect(models.getByRole("row")).toHaveCount(12);
  await models.getByRole("button", { name: "Show all 13" }).click();
  await expect(models.getByRole("row")).toHaveCount(15);
  await region(page, "Brands").getByRole("link", { name: "FXA" }).click();
  await expect(page).toHaveURL(/brand=fxa/);
  await expect(page.getByText("Showing FXA only.")).toBeVisible();
  await expect(models.getByRole("row")).toHaveCount(3);
  await expect(region(page, "Brands")).toHaveCount(0);

  await page.getByRole("link", { name: "Last 7 days" }).click();
  await expect(page).toHaveURL(/period=7d&brand=fxa/);
  await expect(
    figures(page)
      .getByText(/vs the previous 7 days$/)
      .first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Show all brands" }).click();
  await expect(region(page, "Brands")).toBeVisible();

  // Other dates; past 93 days the hours say why they aren't there.
  await page.getByText("Other dates").click();
  await page.getByLabel("From").fill("2026-01-01");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/from=2026-01-01/);
  await loaded(page);
  await expect(page.getByText("Choose 93 days or fewer to see the hours.")).toBeVisible();
  await expect(figures(page).getByText(/No full comparison/)).toHaveCount(3);

  // Nothing is read again until somebody asks.
  const before = await reads();
  await page.waitForTimeout(1500);
  expect(await reads()).toBe(before);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect.poll(reads).toBeGreaterThan(before);
});

test("a market chosen says the figures cover every one", async ({ page }) => {
  await signInFully(page, VIEWER, "/analytics");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByText("These figures cover every market.")).toBeVisible();
});

test("the picture checks are there for operations, and never asked for a viewer", async ({
  page,
}) => {
  await signInFully(page, VIEWER, "/analytics");
  await loaded(page);
  expect((await requestLog()).some((r) => r.path.endsWith("admin_ops_uptime"))).toBe(false);
  await page.context().clearCookies();
  await signInFully(page, OPS, "/analytics");
  await expect(figures(page).getByText("99.9%")).toBeVisible();
  await expect(figures(page).getByText("9,990 of 10,000 checks, last 30 days")).toBeVisible();
});

const late = (mode: string) => control("analytics", { late: mode });
const week = "/analytics?period=7d";

test("official names, test-drive requests and page speed, once the database has them", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await page.goto(week);
  await loaded(page);
  // Without the three functions the page is as it was before them.
  await expect(figures(page).getByRole("term")).toHaveCount(6);
  await expect(region(page, "Page speed")).toHaveCount(0);
  await expect(region(page, "Brands").getByRole("link", { name: "FXA" })).toBeVisible();

  await late("normal");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(figures(page).getByRole("term")).toHaveCount(7);
  const requests = figures(page).getByText("Test-drive requests");
  await expect(requests.first()).toBeVisible();
  const models = region(page, "Most used models");
  await expect(models.getByText("Alpha One")).toBeVisible();
  await expect(models.getByText("Alpha 02")).toBeVisible(); // no official name
  await region(page, "Brands").getByRole("link", { name: "Fixture A" }).click();
  await expect(page.getByText("Showing Fixture A only.")).toBeVisible();
  // One brand's requests; the speed stays every brand's, and says so.
  await expect(figures(page).getByText("56", { exact: true })).toBeVisible();
  const speed = region(page, "Page speed");
  await expect(speed.getByText(/every brand together/)).toBeVisible();
  await expect(
    speed.getByText(/^The middle page was fast in \d of 6 recorded days\./),
  ).toBeVisible();
  await speed.getByText("Show as a table").click();
  await expect(speed.getByRole("table").getByRole("row")).toHaveCount(8);
  await page.getByRole("link", { name: "Today" }).click();
  await expect(speed.getByText(/recorded hours\./)).toBeVisible();

  // A viewer has the names and the requests, and is never asked about the speed.
  await page.context().clearCookies();
  const before = (await requestLog()).length;
  await signInFully(page, VIEWER);
  await page.goto(week);
  await expect(figures(page).getByRole("term")).toHaveCount(6);
  await expect(region(page, "When they come").getByText("Busiest")).toBeVisible();
  await expect(speed).toHaveCount(0);
  const asked = (await requestLog()).slice(before);
  expect(asked.some((r) => r.path.endsWith("admin_ops_traffic"))).toBe(false);

  // Only those three failing leaves the rest standing.
  await late("down");
  await page.context().clearCookies();
  await signInFully(page, OPS);
  await page.goto(week);
  await loaded(page);
  await expect(figures(page).getByText("Couldn't be loaded")).toBeVisible();
  await expect(page.getByText("The page speed couldn't be loaded.")).toBeVisible();
  await expect(models.getByText("Alpha 01")).toBeVisible();
});

test("a role without the area is refused", async ({ page }) => {
  await signInFully(page, staffEmail("artist"));
  await page.goto("/analytics");
  await expect(page).toHaveURL(/\/no-access$/);
  expect((await requestLog()).some((r) => r.path.includes("admin_analytics"))).toBe(false);
});

test("failed, half failed, empty and loading each say so", async ({ page }) => {
  await control("analytics", { mode: "down" });
  await signInFully(page, OPS, "/analytics");
  await expect(page.getByText("The figures couldn't be loaded.")).toBeVisible();
  await expect(page.getByText("The hours couldn't be loaded.")).toBeVisible();
  await control("analytics", { mode: "hours-down" });
  await page.getByRole("button", { name: "Refresh" }).click();
  await loaded(page);
  await expect(page.getByText("The hours couldn't be loaded.")).toBeVisible();
  await control("analytics", { mode: "empty" });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Nothing was recorded in this period.")).toHaveCount(2);
  await control("analytics", { mode: "slow" });
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("Loading the figures…")).toBeVisible();
  await loaded(page);
});

test("the kill path: admin_analytics off, the shell with its one line and nothing read", async ({
  page,
}) => {
  await control("analytics", { enabled: false });
  await signInFully(page, OPS, "/analytics");
  await expect(page.getByText("Analytics arrives in A19b.")).toBeVisible();
  expect((await requestLog()).some((r) => r.path.includes("admin_analytics"))).toBe(false);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      for (const mode of ["missing", "normal"] as const)
        test(`everything fits, targets are 44 px, axe finds nothing, nothing moves (names, requests and speed ${mode})`, async ({
          page,
        }) => {
          await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
          await late(mode);
          await signInFully(page, OPS, "/analytics");
          await loaded(page);
          await expect(page.getByText("Busiest: Thursday")).toBeVisible();
          await expect(region(page, "Page speed")).toHaveCount(mode === "normal" ? 1 : 0);
          await proof(page, `analytics-${mode}-${width}-${colorScheme}`);
          // The tables too.
          for (const summary of await page.getByText("Show as a table").all())
            await summary.click();
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [
              ...document.querySelectorAll("main button, main a, main summary, main input"),
            ].flatMap((el) => {
              const box = el.getBoundingClientRect();
              const shown = box.width > 0 && box.height > 0;
              return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            }),
            moving: document.getAnimations().length,
          }));
          expect(layout).toEqual({ overflows: false, small: [], moving: 0 });
          // From the top: opening a table scrolls, and the sticky bar can half cover a button.
          await page.evaluate(() => window.scrollTo(0, 0));
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(
            violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
          ).toEqual([]);
          await proof(page, `analytics-${mode}-${width}-${colorScheme}-tables`);
        });
    });
  }
}
