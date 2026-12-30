// The new Overview (A6, admin_overview_v2) in a real browser, against the built admin and the contract
// fake: its order and its links, one read for each question, each role's parts, the market, what a failed or
// empty read says, the kill path, and the layout with axe at 390, 768, 1440 and 2560 px in both themes.
// Fixture figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const status = (page: Page) => region(page, "Whether everything is working");
const visits = (page: Page) => region(page, "Visits that used a configurator");
const needs = (page: Page) => region(page, "Needs you");
const business = (page: Page) => region(page, "Business");
const products = (page: Page) => region(page, "Our products");
const movers = (page: Page) => region(page, "Biggest changes this week");
const markets = (page: Page) => region(page, "By market, 30 days");
const clients = (page: Page) => region(page, "Clients");
const ahead = (page: Page) => region(page, "Coming up");
const asked = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;
const ready = async (page: Page) =>
  expect(page.getByText(/^(Loading|Checking what)/).filter({ visible: true })).toHaveCount(0);

test.beforeEach(async () => {
  await control("reset");
  await control("overview", { enabled: true, v2: true });
  for (const page of [
    "leads-flag",
    "analytics",
    "clients",
    "changes-flag",
    "finance",
    "brochures",
    "ngen",
    "system",
  ])
    await control(page, { enabled: true });
  await control("cars", { enabled: true, mode: "figures" });
  // Each car's own days, as the live project has them.
  await control("analytics", { cars: "normal" });
});

test("the owner: the parts in the design's order, each from one read, each on to its page", async ({
  page,
}) => {
  await signInFully(page, staffEmail("superadmin"));
  await expect(ahead(page)).toBeVisible();
  await ready(page);
  const titles = await page.getByRole("heading", { level: 2 }).allTextContents();
  expect(titles).toEqual([
    "Visits that used a configurator",
    "Needs you",
    "Our products",
    "Biggest changes this week",
    "By market, 30 days",
    "Clients",
    "Coming up",
  ]);
  await expect(business(page).getByRole("term")).toHaveText([
    "New leads",
    "Clients",
    "Invoiced this month",
    "Hosting and AI this month",
  ]);
  await expect(needs(page).getByRole("listitem").filter({ visible: true })).toHaveCount(5);
  // The chart: 30 days, 7 of them the week, and today apart.
  await expect(visits(page).locator("[data-day]")).toHaveCount(30);
  await expect(visits(page).locator("[data-day=week]")).toHaveCount(7);
  await expect(visits(page).locator("[data-day=today]")).toHaveCount(1);
  // The questions two parts share are asked once: the days in two halves.
  expect(await asked("admin_analytics_car_daily")).toBe(2);
  for (const name of [
    "admin_clients",
    "admin_catalogue_cars",
    "admin_ngen_analytics",
    "admin_invoices",
    "admin_brochures",
    "admin_ops_failing_streaks",
    "admin_ops_open_problems",
    "admin_finance_costs",
  ])
    expect([name, await asked(name)]).toEqual([name, 1]);

  // The number is its page's number.
  const week = await visits(page).locator("p span").first().textContent();
  await visits(page).getByRole("link", { name: "Analytics" }).click();
  await expect(page).toHaveURL(/\/analytics\?from=.*&to=/);
  await expect(region(page, "Figures for the period").getByRole("definition").first()).toHaveText(
    week ?? "",
  );
});

test("the status line: what isn't working is first, in words, and leads to System", async ({
  page,
}) => {
  await signInFully(page, staffEmail("superadmin"));
  await expect(status(page)).toContainText(/working/);
  await expect(status(page)).toContainText(/As of \d\d:\d\d, Cairo time/);
  await status(page).getByRole("link").click();
  await expect(page).toHaveURL(/\/system$/);
});

test("the biggest changes: the car's own figures behind each line", async ({ page }) => {
  await signInFully(page, staffEmail("marketing"));
  await ready(page);
  const rows = movers(page).getByRole("link", { name: / to / });
  await expect(rows.first()).toBeVisible();
  await rows.first().click();
  await expect(page).toHaveURL(/\/analytics\?from=.*&car=/);
});

test("the market: only what is from there, and its own line", async ({ page }) => {
  await signInFully(page, staffEmail("superadmin"));
  const total = visits(page).locator("p span").first();
  const every = await total.textContent();
  await expect(markets(page).getByRole("listitem").first()).toBeVisible();
  const lines = await markets(page).getByRole("listitem").count();
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByText(/^Only what is in QY/)).toBeVisible();
  await expect(total).not.toHaveText(every ?? "");
  expect(await markets(page).getByRole("listitem").count()).toBeLessThan(lines);
});

test("a configurator two markets share has its own line, and is in neither's number", async ({
  page,
}) => {
  await control("cars", { mode: "figures-shared" });
  await signInFully(page, staffEmail("superadmin"));
  const shared = markets(page).getByRole("listitem").filter({ hasText: ", shared" });
  await expect(shared).toHaveCount(1);
  await expect(shared).toContainText("QX and QY Alpha One, shared");
  await proof(page, "overview-v2-shared");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QX" }).click();
  await expect(visits(page)).toContainText("Not in these totals: ");
  await expect(shared).toHaveCount(1);
});

test("the Showroom: the cars in it and its visits, once the database says which", async ({
  page,
}) => {
  await control("cars", { mode: "normal" });
  await control("page-visits", { enabled: true });
  await signInFully(page, staffEmail("marketing"));
  const showroom = products(page).getByRole("link", { name: /^Showroom/ });
  await expect(showroom).toContainText("1cars in it");
  await expect(showroom).toContainText("500visits");
  await expect(products(page).getByRole("listitem").locator("b:first-child")).toHaveText([
    "Configurators",
    "Brochures",
    "Showroom",
    "N-Gen",
  ]);
  await proof(page, "overview-v2-showroom");
});

test("each role has its own parts, and what it can't read is never asked for", async ({ page }) => {
  const heads = () => page.getByRole("heading", { level: 2 }).allTextContents();
  await signInFully(page, staffEmail("sales"));
  await expect(ahead(page)).toBeVisible();
  await expect(business(page).getByRole("term")).toHaveText([
    "New leads",
    "Clients",
    "Most used car",
  ]);
  await expect(products(page)).toHaveCount(0);
  await expect(status(page)).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await ready(page);
  await proof(page, "overview-v2-sales");
  for (const name of ["admin_finance_costs", "admin_invoices", "admin_finance_invoice_totals"])
    expect([name, await asked(name)]).toEqual([name, 0]);

  for (const [role, parts] of [
    ["finance", ["Needs you", "Clients", "Coming up"]],
    ["tech", ["Needs you", "Our products", "What changed"]],
    ["hr", ["What changed"]],
  ] as const) {
    await page.context().clearCookies();
    await signInFully(page, staffEmail(role));
    await ready(page);
    await expect.poll(heads).toEqual(parts);
  }
});

test("an owner sees another role's page, made of what the owner may read", async ({ page }) => {
  await signInFully(page, staffEmail("superadmin"));
  await page.getByRole("combobox", { name: "See this page as" }).selectOption("Finance");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/as=finance/);
  await expect(region(page, "Needs Finance")).toBeVisible();
  await expect(visits(page)).toHaveCount(0);
  await expect(clients(page)).toBeVisible();
});

test("a read that fails is only its own part, and is never a 0", async ({ page }) => {
  await control("analytics", { mode: "down" });
  await control("finance", { mode: "down" });
  await signInFully(page, staffEmail("superadmin"));
  await expect(visits(page).getByRole("status")).toContainText("couldn't be loaded");
  await expect(movers(page).getByRole("status")).toContainText("couldn't be loaded");
  await expect(business(page).getByText("Couldn't be loaded")).toHaveCount(2);
  await expect(clients(page).getByRole("listitem").first()).toBeVisible();
  await expect(needs(page).getByRole("status")).toContainText("Finance");
  await proof(page, "overview-v2-failed");
});

test("brochure visits: the number of the page they lead to, whichever second tab is on", async ({
  page,
}) => {
  const card = business(page).getByRole("link", { name: /Brochure visits/i });
  for (const ours of [false, true]) {
    await control("page-visits", { enabled: true, ours });
    await page.context().clearCookies();
    await signInFully(page, staffEmail("marketing"));
    const said = await card.getByRole("definition").first().textContent();
    expect(said).toMatch(/^[\d,]+$/);
    await card.click();
    await expect(page).toHaveURL(/tab=visits&pages=brochures$/);
    await expect(
      page
        .getByRole("definition")
        .getByText(said ?? "", { exact: true })
        .first(),
    ).toBeVisible();
  }
});

test("its own flag: off, the first Overview is there as before", async ({ page }) => {
  await control("overview", { v2: false });
  await signInFully(page, staffEmail("superadmin"));
  await expect(region(page, "Your list")).toBeVisible();
  await expect(visits(page)).toHaveCount(0);
  expect(await asked("admin_ops_open_problems")).toBe(0);
  await control("overview", { enabled: false, v2: true });
  await page.reload();
  await expect(visits(page)).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
  [2560, 1440],
] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("nothing overflows and axe finds nothing", async ({ page }) => {
        test.setTimeout(60_000);
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await control("page-visits", { enabled: true });
        await signInFully(page, staffEmail("superadmin"));
        await expect(ahead(page)).toBeVisible();
        await ready(page);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        ).toBeLessThanOrEqual(0);
        await proof(page, `overview-v2-${width}-${colorScheme}`);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      });
    });
