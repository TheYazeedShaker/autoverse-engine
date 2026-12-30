// Changing a car's and a brand's markets (A12, editing step 1) in a real browser, against the built admin and
// the contract fake with admin-mutate's own handler: adding, changing, removing, what stays and why, somebody
// else first, a lost answer, who is offered what, the kill path, and the dialogs with axe at 390, 768 and
// 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { configuratorId } from "./fake-stack/markets.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [OPS, VIEWER] = [staffEmail("ops"), staffEmail("read_only")];
const [K9, VELA] = ["1", "2"].map((n) => `ca400000-0000-4000-8000-00000000000${n}`);
const CAR = `/catalogue?car=${K9}`;
const panel = (page: Page) => page.getByRole("region", { name: "Markets", exact: true });
const line = (page: Page, market: string) =>
  panel(page).getByRole("listitem").filter({ hasText: market });
const sent = async () =>
  (await requestLog()).filter((r) => r.path === "/functions/v1/admin-mutate").length;
const open = async (page: Page, who: string, address: string) => {
  await signInFully(page, who);
  await page.goto(address);
};

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true });
  await control("car-markets", { enabled: true });
});

test("a car: add a market, change what serves it, remove it", async ({ page }) => {
  await open(page, OPS, CAR);
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
  await expect(line(page, "QX")).toContainText("Its own configurator");
  await expect(line(page, "QX")).toContainText("changed there");
  await expect(line(page, "QX").getByRole("button")).toHaveCount(0);

  const add = panel(page).getByRole("button", { name: "Add a market" });
  await add.click();
  const dialog = page.getByRole("dialog", { name: "Add a market to K 9" });
  await dialog.getByRole("button", { name: "Add a market" }).click();
  await expect(dialog.getByText("Choose a market first.")).toBeVisible();
  expect(await sent()).toBe(0);
  await dialog.getByRole("combobox", { name: "Market" }).selectOption("QY");
  await expect(dialog.getByText(/^One configurator for several markets/)).toBeVisible();
  await proof(page, "markets-add");
  await dialog.getByRole("button", { name: "Add a market" }).click();
  await expect(panel(page).getByText("Added QY.")).toBeVisible();
  await expect(line(page, "QY")).toContainText("The same configurator as QX");
  await expect(add).toBeFocused();

  await panel(page).getByRole("button", { name: "Change the configurator in QY" }).click();
  const change = page.getByRole("dialog", { name: "K 9 in QY" });
  await change.getByRole("combobox", { name: "Configurator" }).selectOption("none");
  await change.getByRole("button", { name: "Save" }).click();
  await expect(line(page, "QY")).toContainText("No configurator");

  await panel(page).getByRole("button", { name: "Remove QY" }).click();
  const question = page.getByRole("alertdialog", { name: "Remove K 9 from QY?" });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(panel(page).getByRole("listitem")).toHaveCount(2);
  await panel(page).getByRole("button", { name: "Remove QY" }).click();
  await question.getByRole("button", { name: "Remove it" }).click();
  await expect(panel(page).getByText("Removed QY.")).toBeVisible();
  await expect(panel(page).getByRole("listitem")).toHaveCount(1);
});

test("somebody else first: nothing is saved, and the page shows what is there", async ({
  page,
}) => {
  await control("car-markets", { change: { model: K9, market: "QY", configurator: null } });
  await open(page, OPS, CAR);
  await panel(page).getByRole("button", { name: "Remove QY" }).click();
  await control("car-markets", {
    change: { model: K9, market: "QY", configurator: configuratorId(0) },
  });
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Remove it" }).click();
  await expect(question.getByRole("alert")).toContainText("Somebody else changed this first");
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(line(page, "QY")).toContainText("The same configurator as QX");
});

test("not switched on yet, and an answer that is lost: said, and never tried twice", async ({
  page,
}) => {
  await open(page, OPS, CAR);
  await control("admin-mutate", { mode: "missing" });
  await panel(page).getByRole("button", { name: "Add a market" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Market" }).selectOption("QZ");
  await dialog.getByRole("button", { name: "Add a market" }).click();
  await expect(dialog.getByRole("alert")).toContainText("isn't switched on yet");
  await control("admin-mutate", { mode: "drop" });
  await dialog.getByRole("button", { name: "Add a market" }).click();
  await expect(dialog.getByRole("alert")).toContainText("couldn't confirm");
  await expect(dialog.getByRole("button")).toHaveText(["Close"]);
});

test("a brand: add a country, then remove it; what stays says why", async ({ page }) => {
  await open(page, OPS, "/catalogue?brand=lumora");
  await expect(line(page, "QX")).toContainText("It stays while something belongs to it");
  await expect(line(page, "QX").getByRole("button")).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Add a market" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a market to Lumora" });
  await dialog.getByRole("combobox", { name: "Market" }).selectOption("Saudi Arabia");
  await dialog.getByRole("combobox", { name: "Language" }).selectOption("Arabic");
  await expect(dialog.getByText(/^Prices there are in SAR/)).toBeVisible();
  await dialog.getByRole("button", { name: "Add a market" }).click();
  await expect(line(page, "Saudi Arabia")).toContainText("SAR · Arabic");
  await proof(page, "markets-brand");
  await panel(page).getByRole("button", { name: "Remove Saudi Arabia" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove it" }).click();
  await expect(line(page, "Saudi Arabia")).toHaveCount(0);
});

test("a person who may only look sees the markets and no button", async ({ page }) => {
  await open(page, VIEWER, `/catalogue?car=${VELA}`);
  await expect(panel(page).getByRole("listitem")).toHaveCount(2);
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  await expect(panel(page)).toContainText("Only an owner, operations, tech or an artist");
});

test("the kill path, a database without the functions, and a failure", async ({ page }) => {
  await control("car-markets", { enabled: false });
  await open(page, OPS, CAR);
  await expect(page.getByRole("heading", { name: "K 9" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  expect((await requestLog()).filter((r) => r.path.endsWith("/admin_car_markets"))).toEqual([]);
  await control("car-markets", { enabled: true, mode: "missing" });
  await page.reload();
  await expect(page.getByRole("heading", { name: "K 9" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await control("car-markets", { mode: "down" });
  await page.reload();
  await expect(panel(page).getByRole("alert")).toContainText("couldn't be loaded");
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("the panel and its dialog fit, targets are 44 px, axe finds nothing", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        const check = async (name: string) => {
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [
              ...document.querySelectorAll(
                "main button, main a, main select, [role=dialog] button, [role=dialog] select",
              ),
            ].flatMap((el) => {
              const box = el.getBoundingClientRect();
              return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            }),
          }));
          expect(layout, name).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(violations.map((v) => v.id)).toEqual([]);
          await proof(page, `markets-${name}-${width}-${colorScheme}`);
        };
        await open(page, OPS, "/catalogue?brand=lumora");
        await expect(panel(page).getByRole("listitem")).toHaveCount(3);
        await check("brand");
        await page.goto(CAR);
        await expect(panel(page).getByRole("listitem")).toHaveCount(1);
        await check("car");
        await panel(page).getByRole("button", { name: "Add a market" }).click();
        await page.getByRole("dialog").getByRole("combobox").first().selectOption("QY");
        await check("dialog");
      });
    });
  }
}
