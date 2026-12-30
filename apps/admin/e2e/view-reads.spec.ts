// What the pages show from the reads of 20261231210000_view_reads.sql, in a real browser against the built
// admin and the contract fake: right now on the Overview, what visitors chose on Analytics, Amazon's budget
// on Finance, use against the plan and support access on Clients. Who gets each, the market, a database
// without the reads, a failed one, and the layout with axe at 390, 768 and 1440 px in both themes.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const now = (page: Page) => region(page, "Right now");
const chose = (page: Page) => region(page, "What visitors chose");
const asked = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;
const client = (tab: string, id = CLIENT_IDS.yearly) => `/clients?client=${id}&tab=${tab}`;

test.beforeEach(async () => {
  await control("reset");
  for (const page of ["overview", "analytics", "clients", "finance"])
    await control(page, { enabled: true });
  await control("cars", { enabled: true, mode: "figures" });
});

test("right now: the last hour and day follow the market, and are read only with the page", async ({
  page,
}) => {
  await signInFully(page, staffEmail("marketing"));
  await expect(now(page).getByRole("definition")).toHaveText(["11", "584"]);
  await expect(now(page).getByRole("listitem").first()).toContainText("Alpha One");
  await expect(now(page)).toContainText(/The last visitor on any configurator: \d\d:\d\d/);
  await now(page).getByText("Show as a table").click();
  await expect(now(page).getByRole("row")).toHaveCount(25);
  await expect(now(page).getByRole("row").nth(3)).toContainText("0");
  const before = await asked("admin_analytics_live");
  await page.waitForTimeout(1500);
  expect(await asked("admin_analytics_live")).toBe(before);

  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(now(page).getByRole("definition")).toHaveText(["4", "80"]);
  await now(page).getByRole("link", { name: /Beta/ }).click();
  await expect(page).toHaveURL(/\/analytics\?period=today&car=/);
});

test("who can't open Analytics has no figures from now, and none are asked for", async ({
  page,
}) => {
  await signInFully(page, staffEmail("artist"));
  await expect(region(page, "Your list")).toBeVisible();
  await expect(now(page)).toHaveCount(0);
  expect(await asked("admin_analytics_live")).toBe(0);
});

test("what visitors chose: colours and trims for all, interiors for one car", async ({ page }) => {
  await signInFully(page, staffEmail("marketing"));
  await page.goto("/analytics?period=7d");
  await expect(chose(page).getByRole("listitem").first()).toContainText(
    /^Pearl White[\d,]+ · 75%$/,
  );
  await expect(chose(page)).toContainText("Shown for one car");
  expect(await asked("admin_analytics_interiors")).toBe(0);
  await page.getByRole("link", { name: "Figures for Alpha 01" }).click();
  await expect(chose(page)).toContainText("Tan Leather60 · 60%");
  await expect(chose(page)).toContainText("Not named10 · 10%");
  const car = new URL(page.url()).searchParams.get("car") ?? "";
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/analytics?from=${day(120)}&to=${day(1)}&car=${encodeURIComponent(car)}`);
  await expect(chose(page)).toContainText("Shown for 93 days at most.");
});

test("Amazon's budget is for finance, and warns before it is passed", async ({ page }) => {
  await signInFully(page, staffEmail("finance"), "/finance");
  const costs = region(page, "What it costs to run");
  await expect(costs).toContainText("$150.50 of $200 spent in");
  await expect(costs).toContainText(
    "Amazon expects $233.40 by the end of the month, past the budget.",
  );
  await control("view-reads", { mode: "empty" });
  await page.reload();
  await expect(costs).toContainText("Not read yet.");
  await control("view-reads", { mode: "down" });
  await page.reload();
  await expect(costs).toContainText("Amazon's budget couldn't be loaded.");
  await expect(costs.getByRole("table")).toBeVisible();
});

test("a client past its plan: the Overview's line, the list, and its own page", async ({
  page,
}) => {
  await signInFully(page, staffEmail("sales"));
  const line = region(page, "Your list").getByRole("link", { name: "Client past its plan" });
  await expect(line).toContainText("Fixture Motors: 5 cars online, plan allows 3");
  await line.click();
  await expect(page.getByRole("heading", { level: 2, name: "Fixture Motors" })).toBeVisible();
  await page.goto(client("plan"));
  const use = region(page, "Use against the plan");
  await expect(use.getByRole("listitem").first()).toContainText("5 of 3");
  await expect(use.getByRole("listitem").first()).toContainText("2 past the plan");
  await expect(use.getByRole("listitem").last()).toContainText("3 of 9");
  await page.goto(client("plan", CLIENT_IDS.openTrial));
  await expect(use).toContainText("Nothing to count");

  await page.goto("/clients?show=over");
  await expect(page.getByText("Only clients past their plan.")).toBeVisible();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);
  await expect(page.getByRole("table")).toContainText("Past its plan");
  await control("view-reads", { mode: "down" });
  await page.reload();
  await expect(page.getByText("so none can be listed")).toBeVisible();
});

test("who let our support in: above the list, and on the client", async ({ page }) => {
  await signInFully(page, staffEmail("ops"), "/clients");
  const open = region(page, "N-Gen is open to our support");
  await expect(open.getByRole("listitem")).toHaveCount(1);
  await open.getByRole("link", { name: /Fixture Motors until .*, Cairo time/ }).click();
  await expect(region(page, "Support access")).toContainText("Open to our staff until");
  await page.goto(client("studio", CLIENT_IDS.trial));
  await expect(region(page, "Support access")).toContainText(
    "Closed. To let us in, an owner there",
  );
});

test("a database without these reads is the pages as they were", async ({ page }) => {
  await control("view-reads", { mode: "missing" });
  await signInFully(page, staffEmail("superadmin"));
  await expect(region(page, "Most used cars, 30 days")).toBeVisible();
  await expect(now(page)).toHaveCount(0);
  await expect(page.getByText(/Couldn't be read/)).toHaveCount(0);
  await page.goto("/clients");
  await expect(page.getByRole("table").first()).toBeVisible();
  await expect(region(page, "N-Gen is open to our support")).toHaveCount(0);
  await page.goto(client("plan"));
  await expect(region(page, "Contract")).toBeVisible();
  await expect(region(page, "Use against the plan")).toHaveCount(0);
  await page.goto("/finance");
  await expect(region(page, "What it costs to run")).not.toContainText("Amazon against");
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("each part fits, its targets are 44 px, and axe finds nothing", async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, staffEmail("superadmin"));
        for (const [name, address, part] of [
          ["now", "/", "Right now"],
          ["chose", "/analytics?period=7d&car=fxa/alpha-01", "What visitors chose"],
          ["budget", "/finance", "What it costs to run"],
          ["over", "/clients", "N-Gen is open to our support"],
          ["plan", client("plan"), "Use against the plan"],
          ["support", client("studio"), "Support access"],
        ] as const) {
          await page.goto(address);
          await expect(region(page, part)).toBeVisible();
          await page.waitForLoadState("networkidle");
          await proof(page, `view-${name}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main button, main a, main summary")].flatMap(
              (el) => {
                const box = el.getBoundingClientRect();
                const shown = box.width > 0 && box.height > 0;
                return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
              },
            ),
          }));
          expect.soft(layout, name).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              violations.map(
                (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
              ),
              name,
            )
            .toEqual([]);
        }
      });
    });
