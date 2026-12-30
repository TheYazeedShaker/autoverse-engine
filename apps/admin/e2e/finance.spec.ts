// The Finance page (A22), view only, in a real browser against the built admin and the contract fake: what
// needs doing and where each line leads, the figures, the three lists, who may see it, what each role is
// offered, the kill path, every state, and the layout with axe at 390, 768 and 1440 px in both themes.
// Made-up clients and amounts only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const FINANCE = staffEmail("finance");
const ADMIN = "https://configurator.example.test/admin/finance";
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const figure = (page: Page, name: RegExp) =>
  region(page, "Summary")
    .locator("dl")
    .filter({ has: page.getByRole("term").filter({ hasText: name }) });
const rows = (page: Page, list: string) => region(page, list).getByRole("row");
const reads = async () =>
  (await requestLog()).filter((r) => /admin_(finance_|invoices)/.test(r.path)).length;

test.beforeEach(async () => {
  await control("reset");
  for (const on of ["finance", "clients", "plans", "analytics"])
    await control(on, { enabled: true });
});

test("what needs doing leads to its list, and the figures are the whole company's", async ({
  page,
}) => {
  await signInFully(page, FINANCE, "/finance");
  await expectShell(page, "Fixture finance, Finance", "Finance");
  await expect(page.getByText("All markets").first()).toBeVisible();
  const todo = region(page, "What needs doing").getByRole("link");
  await expect(todo).toHaveCount(6);
  await expect(todo.first()).toContainText("Invoices past their due day");
  await expect(todo.first()).toContainText("Longest: Late Cars, 56 days late");

  await expect(figure(page, /^Revenue a month/)).toContainText(/\$951\s*EGP\s578/);
  await expect(figure(page, /^Clients owe/)).toContainText("$378 + EGP 1,155 of it is late");
  await expect(figure(page, /^Hosting and AI/)).toContainText("$129");
  await expect(region(page, "N-Gen tokens")).toContainText("8,600");
  await expect(region(page, "Invoiced, month by month")).toContainText("In Egyptian pounds");

  await expect(rows(page, "Invoices")).toHaveCount(10);
  await todo.first().click();
  await expect(page).toHaveURL(/\/finance\?invoices=overdue#invoices$/);
  await expect(rows(page, "Invoices")).toHaveCount(4);
  await todo.filter({ hasText: "Trial ends soon" }).click();
  await expect(rows(page, "Contracts")).toHaveCount(2);
  await expect(rows(page, "Contracts").last()).toContainText("Week Trial Cars");
});

test("the lists filter in the browser, link to the client, and open the current admin", async ({
  page,
}) => {
  await signInFully(page, FINANCE, "/finance");
  const invoices = region(page, "Invoices");
  const draft = invoices.getByRole("row").filter({ hasText: "FX-2026-0009" });
  await expect(draft.getByRole("link", { name: /^Invoice FX-2026-0009/ })).toHaveAttribute(
    "href",
    `${ADMIN}/invoice/47000000-0000-4000-8000-000000000009`,
  );
  await expect(draft.getByRole("link", { name: /^Check and send/ })).toHaveAttribute(
    "href",
    `${ADMIN}#invoices`,
  );
  await expect(draft.getByRole("link", { name: "Fixture Motors" })).toHaveAttribute(
    "href",
    /^\/clients\?client=/,
  );
  await expect(main(page).getByRole("link", { name: /^New invoice\. Opens/ })).toHaveAttribute(
    "href",
    `${ADMIN}#invoices`,
  );
  const before = await reads();
  await invoices.getByRole("combobox", { name: "State" }).selectOption("paid");
  await expect(invoices.getByRole("row")).toHaveCount(3);
  await invoices.getByRole("searchbox").fill("gone");
  await expect(invoices.getByRole("row")).toHaveCount(2);
  const contracts = region(page, "Contracts");
  await contracts.getByRole("combobox", { name: "Show" }).selectOption("running");
  await expect(contracts.getByRole("row")).toHaveCount(3);
  await expect(rows(page, "Exceptions running out")).toHaveCount(3);
  expect(await reads()).toBe(before);
});

test("an advisor reads all of it and is offered no change", async ({ page }) => {
  await signInFully(page, staffEmail("advisor"), "/finance");
  await expect(rows(page, "Invoices")).toHaveCount(10);
  await expect(
    main(page).getByRole("link", {
      name: /^(New invoice|Check and send|Record a payment|Costs in)/,
    }),
  ).toHaveCount(0);
});

test("a role without the area is refused, and no amount is asked for", async ({ page }) => {
  await signInFully(page, staffEmail("ops"));
  await page.goto("/finance");
  await expect(region(page, "Invoices")).toHaveCount(0);
  expect(await reads()).toBe(0);
});

test("the kill path: the flag off, one line, and nothing is read", async ({ page }) => {
  await control("finance", { enabled: false });
  await signInFully(page, FINANCE, "/finance");
  await expect(main(page).getByText("Finance arrives in A22.")).toBeVisible();
  expect(await reads()).toBe(0);
});

test("loading, a part that is missing, a failure and nothing yet", async ({ page }) => {
  await control("finance", { mode: "no-exceptions" });
  await signInFully(page, FINANCE, "/finance");
  await expect(main(page).getByText(/^Exceptions can't be shown yet/)).toBeVisible();
  await expect(main(page).getByText("Part of this list couldn't be loaded.")).toBeVisible();
  await control("finance", { mode: "down" });
  await page.reload();
  await expect(figure(page, /^Clients owe/)).toContainText("—Couldn't be loaded");
  await expect(region(page, "Contracts").getByRole("table")).toBeVisible();
  await proof(page, "finance-failed");
  await control("clients", { mode: "down" });
  await page.reload();
  await expect(main(page).getByRole("alert")).toContainText("couldn't be loaded");
  await control("clients", { mode: "normal" });
  await control("finance", { mode: "slow" });
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(main(page).getByText("Loading the finance figures…")).toBeVisible();
  await expect(rows(page, "Invoices")).toHaveCount(10);
  await control("finance", { mode: "empty" });
  await control("clients", { mode: "empty" });
  await page.reload();
  await expect(main(page).getByText(/^Nothing needs doing/)).toBeVisible();
  await expect(figure(page, /^Clients owe/)).toContainText("$0Nothing is late");
  await expect(main(page).getByText("No invoice here.")).toBeVisible();
  await proof(page, "finance-empty");
});

test.describe("on a phone", () => {
  const [width, height] = [390, 844] as const;
  test.use({ viewport: { width, height } });
  test("five invoices a page, and the other lists are closed until asked for", async ({ page }) => {
    await signInFully(page, FINANCE, "/finance");
    await expect(region(page, "Invoices").getByRole("listitem")).toHaveCount(5);
    const contracts = page.getByRole("button", { name: "Contracts 6" });
    await expect(contracts).toHaveAttribute("aria-expanded", "false");
    await expect(region(page, "Contracts")).toHaveCount(0);
    await contracts.click();
    await expect(region(page, "Contracts").getByRole("listitem")).toHaveCount(5);
    // A line of "What needs doing" opens the list it counts.
    await region(page, "What needs doing")
      .getByRole("link", { name: /Exceptions run out/ })
      .click();
    await expect(region(page, "Exceptions running out").getByRole("listitem")).toHaveCount(2);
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
      test("layout: everything fits, targets are 44 px, axe finds nothing, nothing moves", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, FINANCE, "/finance");
        await expect(figure(page, /^Clients owe/)).toBeVisible();
        await proof(page, `finance-${width}-${colorScheme}`);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [
            ...document.querySelectorAll("main button, main a, main select, main summary"),
          ].flatMap((el) => {
            const box = el.getBoundingClientRect();
            return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
          }),
          moving: document.getAnimations().length,
        }));
        expect(layout).toEqual({ overflows: false, small: [], moving: 0 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
      });
    });
  }
}
