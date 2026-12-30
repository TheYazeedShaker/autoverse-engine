// The top bar's search and alert bell, one invoice on Finance, and a client's websites, in a real browser
// against the built admin and the contract fake: who gets each, the keyboard, what is read and when, the
// kill path, every state, and the layout with axe at 390, 768 and 1440 px in both themes. Made-up data only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OPS = staffEmail("ops");
const box = (page: Page) => page.getByRole("combobox", { name: "Find a page, brand or car" });
const results = (page: Page) => page.getByRole("listbox", { name: "Places" }).getByRole("option");
const opener = (page: Page) => page.getByRole("button", { name: "Search", exact: true });
const bell = (page: Page) => page.getByRole("button", { name: /^Alerts/ });
const panel = (page: Page) => page.getByRole("dialog", { name: "Alerts" });
const reads = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;
const invoice = (n: number) =>
  `/finance?invoice=47000000-0000-4000-8000-${`${n}`.padStart(12, "0")}`;

/** Nothing scrolls sideways, every target is 44 px, and axe finds nothing. */
async function sound(page: Page) {
  const layout = await page.evaluate(() => ({
    overflows: document.documentElement.scrollWidth > window.innerWidth,
    small: [
      ...document.querySelectorAll(
        "header button, main a, main button, [role=dialog] :is(a, button)",
      ),
    ].flatMap((el) => {
      const at = el.getBoundingClientRect();
      return at.width > 1 && (at.width < 44 || at.height < 44) ? [el.textContent] : [];
    }),
  }));
  expect(layout).toEqual({ overflows: false, small: [] });
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
}

test.beforeEach(async () => {
  await control("reset");
  for (const on of ["top-bar", "finance", "clients", "system"])
    await control(on, { enabled: true });
  await control("cars", { enabled: true });
  await control("live", { distribution: true });
});

test('"/" opens the search, the keyboard chooses, and cars are read only then', async ({
  page,
}) => {
  await signInFully(page, OPS, "/system");
  await expect(bell(page)).toBeVisible();
  const before = await reads("admin_catalogue_cars");
  await page.keyboard.press("/");
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue("");
  await expect(results(page).first()).toContainText("Overview");
  await expect.poll(() => reads("admin_catalogue_cars")).toBe(before + 1);
  await box(page).fill("vela3");
  await expect(results(page).first()).toContainText("Car");
  await box(page).fill("lumora");
  await page.keyboard.press("ArrowDown");
  await expect(results(page).nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowUp");
  await expect(results(page).first()).toContainText("Brand");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/catalogue\?brand=/);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // In a field, "/" is a letter; Escape closes and gives the focus back.
  await page.goto("/clients");
  await page.getByRole("searchbox").first().press("/");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await opener(page).click();
  await box(page).fill("nothing like it");
  await expect(page.getByText("Nothing has that name.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener(page)).toBeFocused();
});

test("a role without the Catalogue finds its own pages and no car; a failed read says so", async ({
  page,
}) => {
  await signInFully(page, staffEmail("finance"), "/finance");
  await opener(page).click();
  await expect(results(page).filter({ hasText: "Finance" })).toHaveCount(1);
  await expect(results(page).filter({ hasText: "Catalogue" })).toHaveCount(0);
  await box(page).fill("lumora");
  await expect(page.getByText("Nothing has that name.")).toBeVisible();
  await page.context().clearCookies();
  await control("cars", { mode: "down" });
  await signInFully(page, OPS, "/clients");
  await opener(page).click();
  await expect(page.getByText(/^Brands and cars couldn't be loaded/)).toBeVisible();
  await expect(results(page).first()).toContainText("Overview");
});

test("the bell: the alerts with the page, once, for who reads System", async ({ page }) => {
  await signInFully(page, OPS, "/clients");
  await expect(bell(page)).toHaveAccessibleName(/^Alerts, \d+ not read$/);
  expect(await reads("admin_ops_alerts")).toBe(1);
  await bell(page).click();
  await expect(panel(page).getByRole("listitem").first()).toContainText("stopped working");
  expect(await reads("admin_ops_alerts")).toBe(1);
  await page.keyboard.press("Escape");
  await expect(bell(page)).toBeFocused();
  await bell(page).click();
  await panel(page).getByRole("link", { name: "All alerts" }).click();
  await expect(page).toHaveURL(/\/system\?tab=alerts$/);
  await expect(panel(page)).toHaveCount(0);

  await page.context().clearCookies();
  await control("overview", { sections: "down" });
  await signInFully(page, staffEmail("tech"), "/clients").catch(() => undefined);
  await page.goto("/system");
  await bell(page).click();
  await expect(panel(page).getByText(/^Alerts couldn't be loaded/)).toBeVisible();

  await page.context().clearCookies();
  await signInFully(page, staffEmail("sales"), "/clients");
  await expect(opener(page)).toBeVisible();
  const asked = await reads("admin_ops_alerts");
  await page.reload();
  await expect(bell(page)).toHaveCount(0);
  expect(await reads("admin_ops_alerts")).toBe(asked);
});

test("on the Overview the bell and the list are one read", async ({ page }) => {
  await control("overview", { enabled: true });
  await signInFully(page, OPS);
  await expect(page.getByRole("region", { name: "Alerts" })).toBeVisible();
  await expect(bell(page)).toBeVisible();
  expect(await reads("admin_ops_alerts")).toBe(1);
});

test("the kill path: the flag off, neither is there and no alert is read", async ({ page }) => {
  await control("top-bar", { enabled: false });
  await signInFully(page, OPS, "/clients");
  await expect(page.getByRole("searchbox").first()).toBeVisible();
  await expect(opener(page)).toHaveCount(0);
  await expect(bell(page)).toHaveCount(0);
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("/");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await reads("admin_ops_alerts")).toBe(0);
});

test("one invoice: its lines, its sums and its payments", async ({ page }) => {
  await signInFully(page, staffEmail("finance"), "/finance");
  await page.getByRole("link", { name: "Invoice FX-2026-0004, its lines and payments" }).click();
  await expect(page).toHaveURL(/\/finance\?invoice=/);
  const lines = page.getByRole("region", { name: "What it is for" });
  await expect(lines.getByRole("row")).toHaveCount(3);
  await expect(lines).toContainText(/TaxEGP\s0/);
  await expect(lines).toContainText(/Still owedEGP\s577.70/);
  const paid = page.getByRole("region", { name: "Payments" });
  await expect(paid.getByRole("row")).toHaveCount(3);
  await expect(paid).toContainText("Void, not counted: Typed twice");
  await expect(page.getByRole("link", { name: /^Print\./ })).toHaveAttribute(
    "href",
    /\/admin\/finance\/invoice\/47000000-0000-4000-8000-000000000004$/,
  );
  await expect(page.getByRole("link", { name: /^Record a payment/ })).toBeVisible();
  await page.goto(invoice(9));
  await expect(page.getByText("No payment is recorded.")).toBeVisible();
  await expect(lines).not.toContainText("Still owed");
  await page.goto(invoice(2));
  await expect(page.getByText("Sent to the wrong client")).toBeVisible();
  await page.goto(invoice(99));
  await expect(page.getByText("There is no such invoice.")).toBeVisible();
  await page.getByRole("link", { name: "See all invoices" }).click();
  await expect(page.getByRole("region", { name: "Invoices" })).toBeVisible();

  await page.context().clearCookies();
  await signInFully(page, staffEmail("advisor"), "/finance");
  await page.goto(invoice(4));
  await expect(paid.getByRole("row")).toHaveCount(3);
  await expect(page.getByRole("link", { name: /^Record a payment/ })).toHaveCount(0);
  await page.context().clearCookies();
  await signInFully(page, OPS);
  const before = await reads("admin_invoice");
  await page.goto(invoice(4));
  await expect(page.getByText("FX-2026-0004")).toHaveCount(0);
  expect(await reads("admin_invoice")).toBe(before);
});

test("a client leads to the websites that show its cars, for who may see them", async ({
  page,
}) => {
  await control("cars", { mode: "figures" });
  await signInFully(page, OPS, "/clients");
  await page.getByRole("link", { name: "Fixture Motors" }).first().click();
  const link = page.getByRole("link", { name: /^Websites/ }).first();
  await expect(link).toHaveAttribute("href", /^\/distribution\?brand=/);
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await proof(page, `client-websites-${width}`);
  }
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where it's shown");
  await page.context().clearCookies();
  await signInFully(page, staffEmail("finance"), "/clients");
  await page.getByRole("link", { name: "Fixture Motors" }).first().click();
  await expect(page.getByRole("link", { name: /^Changes/ }).last()).toBeVisible();
  await expect(link).toHaveCount(0);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("everything fits, targets are 44 px and axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, staffEmail("superadmin"), "/finance");
        await page.goto(invoice(4));
        await expect(page.getByRole("region", { name: "Payments" })).toBeVisible();
        await expect(bell(page)).toBeVisible();
        // "All markets" is whole, with everything beside it.
        const whole = page.getByRole("banner").getByText("All markets");
        expect(await whole.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await expect(page.getByRole("button", { name: /^Your account/ })).toBeInViewport({
          ratio: 1,
        });
        await proof(page, `invoice-${width}-${colorScheme}`);
        await sound(page);
        await bell(page).click();
        await expect(panel(page)).toBeVisible();
        await proof(page, `bell-${width}-${colorScheme}`);
        await sound(page);
        await page.keyboard.press("Escape");
        // On a phone the search is the first thing in the menu.
        if (width < 768) await page.getByRole("button", { name: "Menu" }).click();
        await opener(page).click();
        await box(page).fill("lumora");
        await expect(results(page).first()).toBeVisible();
        await expect(page.getByText("Loading brands and cars…")).toHaveCount(0);
        await proof(page, `search-${width}-${colorScheme}`);
        await sound(page);
        await results(page).first().click();
        await expect(page).toHaveURL(/\/catalogue\?/);
        await expect(page.getByRole("dialog")).toHaveCount(0);
      });
    });
  }
}
