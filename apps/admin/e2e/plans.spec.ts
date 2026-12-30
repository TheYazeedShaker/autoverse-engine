// A20's Plans page and price book, view only, in a real browser against the built admin and the
// contract fake: what each role gets, the kill path, the failed and empty states, and the layout with
// axe at 390, 768 and 1440 px in both themes. Fixture figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const FINANCE = staffEmail("finance");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const reads = async () =>
  (await requestLog()).filter((r) => /admin_(plans|price_book)$/.test(r.path)).length;

test.beforeEach(async () => {
  await control("reset");
  await control("plans", { enabled: true });
});

test("the plans: prices, contracts and what each includes, and nothing to press", async ({
  page,
}) => {
  await signInFully(page, FINANCE, "/plans");
  await expectShell(page, "Fixture finance, Finance", "Plans");
  const card = (name: string) =>
    page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
  await expect(card("Growth")).toContainText("$1,777.10 a month or $17,771 a year");
  await expect(card("Growth")).toContainText("4 contracts on it");
  await expect(card("Starter")).toContainText("1 contract on it");
  await expect(card("Enterprise")).toContainText("No list price");
  const table = region(page, "What each plan includes").getByRole("table");
  await expect(table.getByRole("row", { name: /^Models online/ })).toContainText("210No limit");
  await expect(table.getByRole("row", { name: /^Interior view/ })).toContainText("NoYesYes");
  await expect(page.getByText("trial's own tokens")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  const before = await reads();
  await page.waitForTimeout(1500);
  expect(await reads()).toBe(before);
});

test("each plan names its clients, and the prices who has an exception, each a link", async ({
  page,
}) => {
  await control("clients", { enabled: true });
  await signInFully(page, FINANCE, "/plans");
  const card = (name: string) =>
    page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
  await expect(card("Growth")).toContainText("Clients: Fixture Motors, Open Trial Cars (On trial)");
  await expect(card("Starter")).toContainText("Late Cars (Late paying)");
  await expect(card("Enterprise")).toContainText("No client is on it now.");
  await page.getByRole("link", { name: "See who has one" }).click();
  await expect(page).toHaveURL(/\/prices$/);
  const table = region(page, "Clients with an exception");
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row").nth(1)).toContainText("$10,777 a year");
  await expect(table.getByRole("row").nth(1)).toContainText("The plan says $17,771 a year");
  await expect(table).toContainText("No end date");
  await expect(region(page, "Trials")).toContainText("Used for: Every client on trial.");
  await expect(region(page, "Trials").getByRole("link", { name: "Week Trial Cars" })).toBeVisible();
  await table.getByRole("link", { name: "Fixture Motors" }).first().click();
  await expect(page).toHaveURL(/\/clients\?client=[0-9a-f-]+&tab=plan$/);
  await expect(page.getByRole("heading", { name: "Fixture Motors" })).toBeVisible();

  // With the clients' read down, both pages keep their own figures and say what is missing.
  await control("clients", { mode: "down" });
  await page.goto("/plans");
  await expect(page.getByText("Which clients are on each plan couldn't be loaded.")).toBeVisible();
  await expect(card("Growth")).toContainText("$1,777.10 a month");
  await page.goto("/prices");
  await expect(page.getByText("The clients' exceptions couldn't be loaded.")).toBeVisible();
  await expect(region(page, "Studio credits")).toContainText("$0.12");
});

test("with the Clients page off, the clients are named but nothing is a link", async ({ page }) => {
  await signInFully(page, FINANCE, "/plans");
  await expect(page.getByText("Fixture Motors")).toBeVisible();
  await expect(page.getByRole("link", { name: "Fixture Motors" })).toHaveCount(0);
});

test("a role without money sees the plans with every price hidden, and no price book", async ({
  page,
}) => {
  await signInFully(page, staffEmail("sales"), "/plans");
  await expect(page.getByText("Price hidden")).toHaveCount(3);
  await expect(page.getByText("only owner, finance and advisor see them")).toBeVisible();
  // 777 is in every plan's price.
  expect(await page.content()).not.toMatch(/777|577\.7/);
  await page.goto("/prices");
  await expect(page).toHaveURL(/\/no-access$/);
  expect((await requestLog()).some((r) => r.path.endsWith("admin_price_book"))).toBe(false);
});

test("the price book: every figure in its unit, and the bank details for finance alone", async ({
  page,
}) => {
  await signInFully(page, FINANCE, "/prices");
  await expect(region(page, "Studio credits")).toContainText("$0.12");
  await expect(region(page, "Top-ups")).toContainText("50,000 tokens$1,377.50");
  await expect(region(page, "Trials")).toContainText("1,000 tokens");
  await expect(region(page, "Invoices")).toContainText("14%");
  await expect(region(page, "Invoices")).toContainText("TAX-FIXTURE");
  await expect(region(page, "Invoices")).toContainText("Not set yet");
  await expect(region(page, "Other")).toContainText("A figure added later");
  await page.context().clearCookies();
  await signInFully(page, staffEmail("advisor"), "/prices");
  await expect(region(page, "Extra charges")).toContainText("$277.70");
  await expect(page.getByText("only owner and finance see these details")).toHaveCount(3);
  expect(await page.content()).not.toMatch(/TAX-FIXTURE|XX00FIXTURE|Fixture Street/);
});

for (const [path, failed, missing, empty, loading] of [
  [
    "/plans",
    "The plans couldn't be loaded.",
    "Plans aren't available here yet",
    "There are no plans yet.",
    "Loading the plans…",
  ],
  [
    "/prices",
    "The price book couldn't be loaded.",
    "The price book isn't available here yet",
    "The price book is empty.",
    "Loading the price book…",
  ],
] as const) {
  test(`${path}: failed, missing, empty, loading and off each say so`, async ({ page }) => {
    await control("plans", { mode: "down" });
    await signInFully(page, FINANCE, path);
    await expect(page.getByText(failed)).toBeVisible();
    await control("plans", { mode: "missing" });
    await page.getByRole("link", { name: "Try again" }).click();
    await expect(page.getByText(missing)).toBeVisible();
    await control("plans", { mode: "empty" });
    await page.reload();
    await expect(page.getByText(empty)).toBeVisible();
    await control("plans", { mode: "slow" });
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByText(loading)).toBeVisible();
    await control("plans", { enabled: false });
    const before = await reads();
    await page.goto(path);
    await expect(page.getByText(/ arrives in A20\.$/)).toBeVisible();
    expect(await reads()).toBe(before);
  });
}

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
        await control("clients", { enabled: true });
        await signInFully(page, FINANCE, "/plans");
        for (const name of ["plans", "prices"]) {
          await page.goto(`/${name}`);
          await expect(page.getByText("use the current admin")).toBeVisible();
          if (name === "prices")
            await expect(region(page, "Clients with an exception")).toBeVisible();
          // On a phone each plan's list is folded: open one, as a person would.
          const folded = page.getByRole("main").locator("summary").first();
          if (width === 390 && name === "plans") await folded.click();
          await proof(page, `${name}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main a, main button, main summary")].flatMap(
              (el) => {
                const box = el.getBoundingClientRect();
                const shown = box.width > 0 && box.height > 0;
                return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
              },
            ),
            moving: document.getAnimations().length,
          }));
          expect(layout, name).toEqual({ overflows: false, small: [], moving: 0 });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(
            violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
            name,
          ).toEqual([]);
        }
      });
    });
  }
}
