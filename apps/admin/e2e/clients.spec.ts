// A16's Clients page, view only, in a real browser against the built admin and the contract fake: the
// list, one client's three tabs, trials, what each role gets, the kill path, the failed and empty
// states, and the layout with axe at 390, 768 and 1440 px in both themes. Fixture clients only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const FINANCE = staffEmail("finance");
const OWNER = staffEmail("superadmin");
const SALES = staffEmail("sales");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const row = (page: Page, name: string) =>
  page.getByRole("table").getByRole("row").filter({ hasText: name });
const reads = async () =>
  (await requestLog()).filter((r) => /admin_(clients?|plans)$/.test(r.path)).length;
const choose = async (page: Page, market: string) => {
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: market }).click();
};
const open = (page: Page, id: string, tab: string) => page.goto(`/clients?client=${id}&tab=${tab}`);

test.beforeEach(async () => {
  await control("reset");
  await control("clients", { enabled: true });
});

test("the journey: the list, a search, one client and its tabs, and back", async ({ page }) => {
  await signInFully(page, FINANCE, "/clients");
  await expectShell(page, "Fixture finance, Finance", "Clients");
  const figures = page.getByRole("region", { name: "Summary" });
  await expect(figures).toContainText("Clients7");
  await expect(figures).toContainText("On trial3");
  await expect(figures).toContainText("Users3");
  // What ends or renews soonest is first; the rest are by name.
  await expect(page.getByRole("table").getByRole("rowheader").getByRole("link")).toHaveText([
    "Late Cars",
    "Week Trial Cars",
    "Fixture House",
    "Fixture Motors",
    "Gone Cars",
    "New Cars",
    "Open Trial Cars",
    "Open Trial, Dated",
  ]);
  await expect(page.getByText("2 contracts end or renew within 60 days")).toBeVisible();
  await expect(row(page, "Fixture Motors")).toContainText("Growth · $950.84 a month");
  await expect(row(page, "Late Cars")).toContainText("EGP 577.70");
  await expect(row(page, "Open Trial Cars")).toContainText("No end date");
  await expect(row(page, "Week Trial Cars")).toContainText("in 4 days");
  await expect(row(page, "Gone Cars")).toContainText("Cancelled");
  await expect(row(page, "New Cars")).toContainText("No contract");
  await expect(row(page, "Fixture House")).toContainText("Our own company");
  // Nothing here changes a client.
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);

  await page.getByRole("searchbox").fill("fixture two");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);
  await page.getByRole("table").getByRole("link", { name: "Fixture Motors" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Fixture Motors" })).toBeVisible();
  await expect(region(page, "Details")).toContainText("billing@fixture-motors.test");
  await expect(region(page, "Brands and markets").getByRole("table")).toContainText(
    "Global (no market)",
  );
  await expect(region(page, "Brands and markets").getByRole("table")).toContainText("EG");

  await page.getByRole("link", { name: "Plan & Billing" }).click();
  await expect(region(page, "Contract")).toContainText("$10,777 a year");
  await expect(region(page, "Contract")).toContainText("Price agreed at 777");
  await expect(region(page, "What else it pays for").getByRole("table")).toContainText("$277.70");
  await expect(region(page, "Exceptions to the plan").getByRole("table")).toContainText("Seats");
  await expect(region(page, "Exceptions to the plan").getByRole("table")).toContainText(
    "Over since",
  );
  await expect(region(page, "Past contracts").getByRole("table")).toContainText("$377.70");

  await page.getByRole("link", { name: "AI Studio" }).click();
  await expect(region(page, "Tokens this year")).toContainText("3,759.5 of 5,000 left");
  await expect(region(page, "Tokens this year")).toContainText("The allowance starts again on");
  await expect(region(page, "Tokens this year")).toContainText("8,000 more in top-ups.");
  await expect(region(page, "Seats")).toContainText("3 of 9");
  await expect(region(page, "Top-ups").getByRole("table")).toContainText("8,123");
  await expect(region(page, "Cars its Studio may use").getByRole("table")).toContainText(
    "Alpha 01",
  );

  // Nothing is read again until somebody asks.
  const before = await reads();
  await page.waitForTimeout(1500);
  expect(await reads()).toBe(before);
  await page.getByRole("link", { name: "← Clients" }).click();
  await expect(row(page, "Fixture Motors")).toBeVisible();
});

test("the market picks the clients, and brands and pages link only where the role may go", async ({
  page,
}) => {
  await control("cars", { enabled: true, mode: "figures" });
  await control("analytics", { enabled: true });
  await control("leads-flag", { enabled: true });
  await signInFully(page, SALES, "/clients");
  await expect(row(page, "Fixture Motors")).toContainText("Fixture Two");
  await expect(row(page, "Fixture Motors")).toContainText("QX · QY");
  const usedOf = async () =>
    Number(
      (await row(page, "Fixture Motors").getByRole("cell").last().innerText()).replace(/,/g, ""),
    );
  const everywhere = await usedOf();
  await choose(page, "QY");
  await expect(page.getByText("Clients in QY. 1 in other markets isn't shown.")).toBeVisible();
  await expect(row(page, "Late Cars")).toHaveCount(0);
  await expect(row(page, "Open Trial Cars")).toContainText("Market not known");
  expect(await usedOf()).toBeLessThan(everywhere);

  await row(page, "Fixture Motors").getByRole("link", { name: "Fixture Motors" }).click();
  const go = region(page, "Go to");
  // No link to Changes: its page isn't switched on.
  await expect(go.getByRole("link")).toHaveText([
    /^Cars Fixture Two/,
    /^Cars FXA/,
    /^Analytics Fixture Two/,
    /^Analytics FXA/,
    /^Leads Fixture Two/,
    /^Leads FXA/,
  ]);
  await go.getByRole("link", { name: /^Analytics FXA/ }).click();
  await expect(page).toHaveURL(/\/analytics\?brand=fxa$/);
  await page.goBack();
  await region(page, "Brands and markets")
    .getByRole("table")
    .getByRole("link", { name: "Fixture Two" })
    .click();
  await expect(page).toHaveURL(/\/catalogue\?brand=fixture-two$/);
});

test("the brands nobody is linked to are listed, for a role that reads the Catalogue", async ({
  page,
}) => {
  await control("cars", { enabled: true });
  await signInFully(page, SALES, "/clients");
  const free = region(page, "Brands with no client");
  await expect(free.getByRole("table").getByRole("row").filter({ hasText: "QY" })).not.toHaveCount(
    0,
  );
  await choose(page, "QY");
  await expect(page.getByText(/^Clients in QY/)).toBeVisible();
  await expect(free.getByRole("table").getByRole("row").filter({ hasText: "QX" })).toHaveCount(0);
});

test("finance, who can't read the Catalogue, gets every client, the reason, and no way in", async ({
  page,
}) => {
  await control("cars", { enabled: true, mode: "figures" });
  await signInFully(page, FINANCE, "/clients");
  await expect(row(page, "Late Cars")).toContainText("Market not known");
  await choose(page, "QY");
  await expect(page.getByText("Your role can't read which market a brand is in")).toBeVisible();
  await expect(row(page, "Late Cars")).toBeVisible();
  await expect(region(page, "Brands with no client")).toHaveCount(0);
  await expect(page.getByRole("main").locator('a[href^="/catalogue"]')).toHaveCount(0);
  expect((await requestLog()).some((r) => r.path.includes("admin_catalogue"))).toBe(false);
});

test("finance follows the market once its own read is there, still with no way in", async ({
  page,
}) => {
  await control("cars", { enabled: true, mode: "figures" });
  await control("analytics", { cars: "normal" });
  await signInFully(page, FINANCE, "/clients");
  await choose(page, "QY");
  await expect(page.getByText(/^Clients in QY/)).toBeVisible();
  await expect(page.getByText("Your role can't read which market a brand is in")).toHaveCount(0);
  await expect(page.getByRole("main").locator('a[href^="/catalogue"]')).toHaveCount(0);
  expect((await requestLog()).some((r) => r.path.includes("admin_catalogue"))).toBe(false);
});

test("a trial with no end date has tokens for the trial, whatever last day the database gives", async ({
  page,
}) => {
  await signInFully(page, FINANCE, "/clients");
  for (const [id, left] of [
    [CLIENT_IDS.openTrial, "616 of 1,000 left"],
    [CLIENT_IDS.openTrialDated, "0 of 1,000 left"],
  ] as const) {
    await open(page, id, "studio");
    await expect(region(page, "Tokens for the trial")).toContainText(left);
    await expect(region(page, "Tokens for the trial")).toContainText("these tokens are given once");
    await expect(page.getByRole("main")).not.toContainText(
      /a month|this month|this year|starts? again|reset/i,
    );
  }
  await open(page, CLIENT_IDS.openTrial, "studio");
  await expect(region(page, "Tokens for the trial")).toContainText("Top-ups wait");
  await open(page, CLIENT_IDS.trial, "studio");
  await expect(region(page, "Tokens for the trial")).toContainText("until the trial's last day");
  await open(page, CLIENT_IDS.left, "studio");
  await expect(region(page, "Tokens")).toContainText("No contract is running");
});

test("a role without money gets the page with every amount hidden, and the reason", async ({
  page,
}) => {
  await signInFully(page, SALES, "/clients");
  await expect(row(page, "Fixture Motors")).toContainText("Growth");
  await expect(row(page, "Fixture Motors")).not.toContainText("a month");
  for (const tab of ["profile", "plan", "studio"]) {
    await open(page, CLIENT_IDS.yearly, tab);
    await expect(page.getByRole("heading", { level: 2, name: "Fixture Motors" })).toBeVisible();
    // 777 is in every amount and every text about money.
    expect(await page.content()).not.toMatch(/777|377\.7|277\.7|8,?123/);
  }
  await open(page, CLIENT_IDS.yearly, "plan");
  await expect(region(page, "Contract")).toContainText("Hidden");
  await expect(region(page, "Contract")).toContainText("Growth");
  await expect(region(page, "Contract")).toContainText("Notes that mention money are hidden");
});

test("a role without the area is refused, and nothing is read", async ({ page }) => {
  await signInFully(page, staffEmail("artist"));
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/no-access$/);
  expect(await reads()).toBe(0);
});

test("failed, missing, empty, unknown and loading each say so", async ({ page }) => {
  await control("clients", { mode: "down" });
  await signInFully(page, FINANCE, "/clients");
  await expect(page.getByText("The clients couldn't be loaded.")).toBeVisible();
  await control("clients", { mode: "missing" });
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page.getByText("Clients aren't available here yet")).toBeVisible();
  await control("clients", { mode: "empty" });
  await page.reload();
  await expect(page.getByText("There are no clients yet.")).toBeVisible();
  await control("clients", { mode: "slow" });
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("Loading the clients…")).toBeVisible();
  // To the end, so none of its reads lands in the next test.
  await expect(row(page, "Fixture Motors")).toBeVisible();
  await control("clients", { mode: "normal" });
  await open(page, "46000000-0000-4000-8000-999999999999", "plan");
  await expect(page.getByText("There is no such client.")).toBeVisible();
  await page.getByRole("link", { name: "See all clients" }).click();
  await expect(row(page, "Fixture Motors")).toBeVisible();
  // Without the plans, an exception shows its own key and the rest of the page stands.
  await control("clients", { mode: "plans-down" });
  await open(page, CLIENT_IDS.yearly, "plan");
  await expect(region(page, "Exceptions to the plan").getByRole("table")).toContainText(
    "studio.seats",
  );
});

test("the kill path: admin_clients off, the shell with its one line and nothing read", async ({
  page,
}) => {
  await control("clients", { enabled: false });
  await signInFully(page, FINANCE, "/clients");
  await expect(page.getByText("Clients arrives in A16.")).toBeVisible();
  await open(page, CLIENT_IDS.yearly, "plan");
  await expect(page.getByText("Clients arrives in A16.")).toBeVisible();
  expect(await reads()).toBe(0);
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
        for (const name of ["cars", "analytics"]) await control(name, { enabled: true });
        await control("cars", { mode: "figures" });
        await control("leads-flag", { enabled: true });
        await signInFully(page, OWNER, "/clients");
        for (const [name, address] of [
          ["list", "/clients"],
          ["profile", `/clients?client=${CLIENT_IDS.yearly}`],
          ["plan", `/clients?client=${CLIENT_IDS.yearly}&tab=plan`],
          ["studio", `/clients?client=${CLIENT_IDS.yearly}&tab=studio`],
          ["trial", `/clients?client=${CLIENT_IDS.openTrial}&tab=studio`],
        ] as const) {
          await page.goto(address);
          await expect(
            page.getByText(name === "list" ? "within 60 days" : "use the current admin"),
          ).toBeVisible();
          await proof(page, `clients-${name}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main button, main a, main label")].flatMap(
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
