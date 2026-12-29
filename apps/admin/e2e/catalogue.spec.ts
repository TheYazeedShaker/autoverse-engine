// The Cars pages (A12), view only, in a real browser against the built admin and the contract fake: the
// list and one car, a brand, the market, the kill path, every state, no control that
// changes anything, and the layout with axe at 390, 768 and 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const VELA = "/catalogue?car=ca400000-0000-4000-8000-000000000002";
const main = (page: Page) => page.getByRole("main");
const row = (page: Page, car: string) => page.getByRole("row").filter({ hasText: car });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const reads = async () =>
  (await requestLog()).filter((r) => r.path.includes("/rpc/admin_catalogue_")).length;

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true });
});

test("the list, a brand, one car and all its parts, and back", async ({ page }) => {
  await signInFully(page, OWNER, "/catalogue");
  await expectShell(page, "Fixture superadmin, Owner", "Catalogue");
  await expect(main(page).getByText("4 cars · 1 published")).toBeVisible();
  await expect(main(page).getByText(/still added and changed in the current admin/)).toBeVisible();
  await expect(row(page, "Vela 3")).toContainText("QXD 129,900");
  await expect(row(page, "Vela 3")).toContainText("QYD 88,000.50");
  await expect(row(page, "Vela 3")).toContainText("Published");
  await expect(row(page, "Orin Hybrid")).toContainText("Coming soon");
  // Sold in two markets, under two brands in today's configurator: each link has its own brand in it.
  const open3 = (market: string) =>
    page.getByRole("link", { name: `Open the configurator, ${market}, for Vela 3, in a new tab` });
  await expect(open3("QX")).toHaveAttribute(
    "href",
    "https://configurator.example.test/Lumora/Lumoravela3/",
  );
  await expect(open3("QY")).toHaveAttribute(
    "href",
    "https://configurator.example.test/Lumoraqy/Lumora%20qyvela_3/",
  );
  // A car the configurator doesn't have gets no link.
  await expect(row(page, "Orin Electric").getByRole("link")).toHaveCount(1);

  await page.getByRole("combobox", { name: "Brand" }).selectOption("lumora");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/brand=lumora/);
  await expect(main(page).getByText("3 cars · 1 published")).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(4);

  await page.getByRole("link", { name: "Vela 3", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Vela 3" })).toBeVisible();
  await expect(open3("QX")).toHaveText("Open the configurator, QX");
  await expect(open3("QY")).toBeVisible();
  await expect(region(page, "Names")).toContainText("فيلا 3");
  await expect(region(page, "State").getByRole("link")).toHaveAttribute(
    "href",
    "https://enhanced.example.test/vela",
  );
  const open = (name: string) => page.getByRole("link", { name, exact: true }).click();
  await open("Card stats");
  await expect(region(page, "Card stats")).toContainText("1,210 hp");
  await open("Trims");
  await expect(region(page, "Base")).toContainText("None, the same as the car");
  await expect(region(page, "Top Line")).toContainText("On request");
  await expect(region(page, "Top Line")).toContainText("QXD 145,900");
  await open("Options");
  await expect(region(page, "Exterior colours").getByRole("listitem")).toHaveCount(3);
  await expect(region(page, "Exterior colours")).toContainText("Only on Top Line");
  await expect(region(page, "Exterior colours")).toContainText("Can't be ordered: Arrives in May");
  await open("Spec ledger");
  await expect(region(page, "Battery and charging")).toContainText("Differs by trim");
  await open("Media");
  await expect(region(page, "Pictures")).toContainText("4096 × 2160");
  await open("Configurator settings");
  await expect(region(page, "Interactions")).toContainText("2–16");
  await expect(region(page, "Opens on")).toContainText("Pearl White");

  // Nothing is read again until somebody asks, and nothing here can change a car.
  const before = await reads();
  await page.waitForTimeout(1500);
  expect(await reads()).toBe(before);
  await expect(main(page).getByRole("button")).toHaveCount(0);
  await expect(main(page).locator("input, select, textarea")).toHaveCount(0);

  await open("All cars");
  await expect(page).toHaveURL(/\/catalogue\?brand=lumora$/);
});

test("the market chosen decides which price the list shows", async ({ page }) => {
  await signInFully(page, OWNER, "/catalogue");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(row(page, "Vela 3")).toContainText("QYD 88,000.50");
  await expect(row(page, "Vela 3")).not.toContainText("QXD");
});

test("everyone who opens the catalogue sees the prices", async ({ page }) => {
  await signInFully(page, staffEmail("artist"), "/catalogue");
  await expect(row(page, "Vela 3")).toContainText("QXD 129,900");
  await page.goto(`${VELA}&tab=trims`);
  await expect(region(page, "Top Line")).toContainText("QXD 145,900");
});

test("a role without the area is refused", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  await page.goto("/catalogue");
  await expect(page).toHaveURL(/\/no-access$/);
  expect(await reads()).toBe(0);
});

test("before the import, failed, not connected, a missing car and loading each say so", async ({
  page,
}) => {
  await control("cars", { mode: "empty" });
  await signInFully(page, OWNER, "/catalogue");
  await expect(
    page.getByRole("heading", { name: "Today's cars haven't been brought in yet." }),
  ).toBeVisible();
  await proof(page, "cars-empty");
  await page.goto(VELA);
  await expect(main(page).getByText("This car isn't here.")).toBeVisible();

  await control("cars", { mode: "down" });
  await page.goto("/catalogue");
  await expect(main(page).getByRole("alert")).toContainText("The cars couldn't be loaded.");
  await control("cars", { mode: "normal" });
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(row(page, "Vela 3")).toBeVisible();

  await control("cars", { mode: "missing" });
  await page.goto("/catalogue");
  await expect(page.getByRole("heading", { name: "This page isn't connected yet." })).toBeVisible();

  await control("cars", { mode: "slow" });
  await page.goto("/catalogue", { waitUntil: "commit" });
  await expect(main(page).getByRole("status")).toHaveText("Loading the cars…");
  await expect(row(page, "Vela 3")).toBeVisible();
});

test("a car with almost nothing recorded says what isn't there", async ({ page }) => {
  await signInFully(page, OWNER);
  const orin = "/catalogue?car=ca400000-0000-4000-8000-000000000003";
  for (const [tab, words] of [
    ["stats", "No figures are recorded for this car yet."],
    ["trims", "This car has no trims."],
    ["options", "This car has no colours or other options."],
    ["specs", "No specifications are recorded for this car yet."],
    ["media", "No pictures are recorded for this car yet."],
    ["settings", "No configurator settings are recorded for this car yet."],
  ] as const) {
    await page.goto(`${orin}&tab=${tab}`);
    await expect(main(page).getByText(words)).toBeVisible();
  }
  // A trim without a price says so for each market, and the list says it once.
  await page.goto("/catalogue?car=ca400000-0000-4000-8000-000000000004&tab=trims");
  await expect(region(page, "One").getByText("No price yet")).toHaveCount(2);
  await page.goto("/catalogue");
  await expect(row(page, "Orin Electric")).toContainText("No price yet");
  // A settings document nobody can read is empty facts, not a broken page.
  await page.goto("/catalogue?car=ca400000-0000-4000-8000-000000000001&tab=settings");
  await expect(main(page).getByText("This car has no interactions.")).toBeVisible();
});

test("switched off, the page is the shell and no car is read", async ({ page }) => {
  await control("cars", { enabled: false });
  await signInFully(page, OWNER, "/catalogue");
  await expect(main(page).getByText("Catalogue arrives in A12.")).toBeVisible();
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

      test("every part fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OWNER, "/catalogue");
        for (const part of [
          "list",
          "identity",
          "stats",
          "trims",
          "options",
          "specs",
          "media",
          "settings",
        ]) {
          await page.goto(part === "list" ? "/catalogue" : `${VELA}&tab=${part}`);
          await expect(main(page).getByText(/still added and changed/)).toBeVisible();
          await proof(page, `cars-${part}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main button, main a, main select")].flatMap(
              (el) => {
                const box = el.getBoundingClientRect();
                const shown = box.width > 0 && box.height > 0;
                return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
              },
            ),
          }));
          expect.soft(layout, part).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              violations.map(
                (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
              ),
              part,
            )
            .toEqual([]);
        }
      });
    });
  }
}
