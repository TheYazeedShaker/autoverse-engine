// One configurator that serves two markets, in a real browser against the built admin and the contract fake:
// the car is under each of its markets, once, and its visits are in no single market's totals. K 9 has one
// configurator for QX and QY; Vela 3 has one for each. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const K9 = "ca400000-0000-4000-8000-000000000001";
const LEFT_OUT = /^Not in these totals: 40 visits that used a car sold in several markets/;
const main = (page: Page) => page.getByRole("main");
const inMarket = async (page: Page, name: string) => {
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("button", { name: `Market: ${name}` })).toBeVisible();
  // The button says it at once; the page says it only when the choice is saved.
  await expect(main(page)).toHaveAttribute("data-market", name);
};

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true, mode: "shared" });
  for (const on of ["overview", "analytics", "clients"]) await control(on, { enabled: true });
});

test("the Catalogue has the car in both markets, once, and says what one market's totals leave out", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/catalogue");
  await expect(main(page).getByText("952", { exact: true })).toBeVisible();
  await expect(main(page).getByText(/^Not in these totals/)).toHaveCount(0);
  await inMarket(page, "QY");
  await expect(main(page).getByRole("heading", { name: "K 9" })).toBeVisible();
  await expect(main(page).getByText("QX · QY")).toBeVisible();
  await expect(main(page).getByText(LEFT_OUT)).toBeVisible();
  await proof(page, "shared-catalogue-qy");

  await page.goto("/catalogue?view=links");
  const row = page.getByRole("row").filter({ hasText: "K 9" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Kestrane · QX and QY");
});

test("the car's page names both markets, and Setup says whose configurator it is", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await page.goto(`/catalogue?car=${K9}`);
  await expect(main(page).getByText("in QX and QY", { exact: false }).first()).toBeVisible();
  await proof(page, "shared-car");
  await page.goto(`/catalogue?car=${K9}&tab=setup&side=QY`);
  await expect(main(page).getByRole("heading", { name: "QY configurator" })).toBeVisible();
  await expect(main(page).getByText("The same configurator as QX.")).toBeVisible();
  await expect(main(page).getByText(/^Different between/)).toHaveCount(0);
  await page.getByRole("link", { name: "QX", exact: true }).click();
  await expect(main(page).getByText("The same configurator as QY.")).toBeVisible();
  await proof(page, "shared-setup");
});

test("Analytics and the Overview name the car, and add its visits to no single market", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/analytics");
  await inMarket(page, "QY");
  await expect(main(page).getByText(LEFT_OUT)).toBeVisible();
  const models = page.getByRole("region", { name: "Most used models", exact: true });
  await expect(models.getByRole("row").filter({ hasText: "QX and QY" })).toHaveCount(1);
  await proof(page, "shared-analytics-qy");
  await page.goto(`/analytics?car=${K9}`);
  await expect(main(page).getByText(/^These figures are for QX and QY together/)).toBeVisible();
  await page.goto("/");
  await expect(main(page).getByText(LEFT_OUT)).toBeVisible();
  await proof(page, "shared-overview-qy");
  await page.goto("/clients");
  await expect(main(page).getByText(LEFT_OUT)).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("everything fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OWNER);
        for (const [name, address] of [
          ["car", `/catalogue?car=${K9}`],
          ["setup", `/catalogue?car=${K9}&tab=setup`],
          ["links", "/catalogue?view=links"],
        ] as const) {
          await page.goto(address);
          await expect(main(page).getByText("K 9").filter({ visible: true }).first()).toBeVisible();
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main button, main a, main select")].flatMap(
              (el) => {
                const box = el.getBoundingClientRect();
                return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
              },
            ),
          }));
          expect(layout, name).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(violations.map((v) => v.id)).toEqual([]);
          await proof(page, `shared-${name}-${width}-${colorScheme}`);
        }
      });
    });
  }
}
