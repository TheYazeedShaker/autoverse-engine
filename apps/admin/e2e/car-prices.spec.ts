// Changing a car's prices and its Arabic name (A12) in a real browser, against the built admin and the contract
// fake with admin-mutate's own handler: setting, changing, removing and using an earlier price again, what the form
// refuses, somebody else first, who is offered what, the kill path, and the panels and dialogs with axe at 390, 768
// and 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [OPS, ARTIST, VIEWER] = [staffEmail("ops"), staffEmail("artist"), staffEmail("read_only")];
const [K9, VELA] = ["1", "2"].map((n) => `ca400000-0000-4000-8000-00000000000${n}`);
const BASE = "ca400000-0000-4000-8000-000000000021";
const CAR = `/catalogue?car=${K9}`;
const LINK = "https://dealer.example.test/s";
const panel = (page: Page) => page.getByRole("region", { name: "Prices", exact: true });
const names = (page: Page) => page.getByRole("region", { name: "Arabic name", exact: true });
const trim = (page: Page, name: string) => panel(page).getByRole("region", { name, exact: true });
const sent = async () =>
  (await requestLog()).filter((r) => r.path === "/functions/v1/admin-mutate").length;
const open = async (page: Page, who: string, address: string) => {
  await signInFully(page, who);
  await page.goto(address);
};

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true });
  await control("car-prices", { enabled: true });
});

test("a price: set it, change it, remove it, and use an earlier one again", async ({ page }) => {
  await open(page, OPS, CAR);
  await expect(trim(page, "S")).toContainText("No price yet");
  const button = panel(page).getByRole("button", { name: "Set a price for S in QX" });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "S in QX" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Type an amount above 0, like 1,250,000.")).toBeVisible();
  await expect(dialog.getByText("Choose whose price it is.")).toBeVisible();
  expect(await sent()).toBe(0);

  await dialog.getByRole("textbox", { name: "Amount in QXD" }).fill("1,250,000");
  await dialog.getByRole("combobox", { name: "Whose price is it?" }).selectOption("no");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("A price that isn't official needs its link.")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Link to the page it is on" }).fill(LINK);
  await proof(page, "prices-form");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(panel(page).getByText("Saved the price of S in QX.")).toBeVisible();
  await expect(trim(page, "S")).toContainText("QXD 1,250,000");
  await expect(trim(page, "S")).toContainText("Not official");
  await expect(trim(page, "S")).toContainText("Buyers never do");
  await expect(
    trim(page, "S").getByRole("link", { name: /dealer\.example\.test/ }),
  ).toHaveAttribute("href", LINK);

  await panel(page).getByRole("button", { name: "Change the price of S in QX" }).click();
  await expect(dialog.getByRole("textbox", { name: "Amount in QXD" })).toHaveValue("1,250,000");
  await dialog.getByRole("combobox", { name: "Price", exact: true }).selectOption("request");
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(trim(page, "S")).toContainText("On request");

  await panel(page).getByRole("button", { name: "Remove the price of S in QX" }).click();
  const question = page.getByRole("alertdialog", { name: "Remove the price of S in QX?" });
  await question.getByRole("button", { name: "Remove it" }).click();
  await expect(panel(page).getByText("Removed the price of S in QX.")).toBeVisible();
  await expect(trim(page, "S")).toContainText("No price yet");

  await panel(page).getByText("3 earlier prices").click();
  const past = panel(page).getByRole("list", { name: "Earlier prices of S in QX" });
  await expect(past.getByRole("listitem")).toHaveText([
    /^Removed/,
    /^On request/,
    /^QXD 1,250,000/,
  ]);
  await expect(past).toContainText("by Fixture ops");
  await proof(page, "prices-history");
  await past.getByRole("button", { name: "Use again: QXD 1,250,000" }).click();
  await expect(dialog.getByRole("textbox", { name: "Link to the page it is on" })).toHaveValue(
    LINK,
  );
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(trim(page, "S")).toContainText("QXD 1,250,000");
});

test("the Arabic name: typed, and taken off", async ({ page }) => {
  await open(page, ARTIST, CAR);
  await expect(names(page)).toContainText("No Arabic name yet");
  await names(page).getByRole("button", { name: "Add the Arabic name" }).click();
  const dialog = page.getByRole("dialog", { name: "K 9 in Arabic" });
  await dialog.getByRole("textbox", { name: "Arabic name" }).fill("K nine");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText(/^Type the name in Arabic letters/)).toBeVisible();
  await dialog.getByRole("textbox", { name: "Arabic name" }).fill("كي 9");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(names(page).getByText("كي 9")).toBeVisible();
  await names(page).getByRole("button", { name: "Change the Arabic name" }).click();
  await dialog.getByRole("textbox", { name: "Arabic name" }).fill("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(names(page)).toContainText("No Arabic name yet");
  // An artist changes the name, and never a price.
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  await expect(panel(page)).toContainText("Only an owner or operations can change a price.");
});

test("a published car says when buyers see its price, and when they stop", async ({ page }) => {
  await open(page, OPS, `/catalogue?car=${VELA}`);
  await panel(page).getByRole("button", { name: "Change the price of Base in QX" }).click();
  const dialog = page.getByRole("dialog", { name: "Base in QX" });
  await expect(dialog.getByText(/buyers see an official price/)).toBeVisible();
  await dialog.getByRole("combobox", { name: "Whose price is it?" }).selectOption("no");
  await expect(dialog.getByText(/buyers see an official price/)).toHaveCount(0);
  await expect(dialog.getByText(/buyers stop seeing its price/)).toBeVisible();
});

test("somebody else first: nothing is saved, and the page shows what is there", async ({
  page,
}) => {
  await open(page, OPS, `/catalogue?car=${VELA}`);
  await panel(page).getByRole("button", { name: "Change the price of Base in QX" }).click();
  await control("car-prices", { change: { trim: BASE, market: "QX", amount: 131000 } });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Amount in QXD" }).fill("5");
  // Nobody recorded when this one was seen, so the form asks.
  await dialog.getByLabel("Day you saw it").fill("2026-12-31");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Somebody else changed this first");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(trim(page, "Base")).toContainText("QXD 131,000");
});

test("a person who may only look sees the prices and no button", async ({ page }) => {
  await open(page, VIEWER, `/catalogue?car=${VELA}`);
  await expect(trim(page, "Top Line")).toContainText("QXD 145,900");
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  await expect(names(page).getByText("فيلا 3")).toBeVisible();
  await expect(names(page).getByRole("button")).toHaveCount(0);
});

test("the kill path, a database without the functions, and a failure", async ({ page }) => {
  await control("car-prices", { enabled: false });
  await open(page, OPS, `/catalogue?car=${VELA}`);
  // The table to look at, as before.
  await expect(page.getByRole("row").filter({ hasText: "Top Line" })).toContainText("QXD 145,900");
  await expect(panel(page)).toHaveCount(0);
  await expect(names(page)).toHaveCount(0);
  expect((await requestLog()).filter((r) => r.path.endsWith("/admin_car_prices"))).toEqual([]);
  for (const mode of ["missing", "refused"]) {
    await control("car-prices", { enabled: true, mode });
    await page.reload();
    await expect(page.getByRole("row").filter({ hasText: "Top Line" })).toContainText(
      "QXD 145,900",
    );
    await expect(panel(page)).toHaveCount(0);
  }
  await control("car-prices", { mode: "down" });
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
      test("the panels and their dialogs fit, targets are 44 px, axe finds nothing", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        const check = async (name: string) => {
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [
              ...document.querySelectorAll(
                "main button, main a, main select, main summary, [role=dialog] button, [role=dialog] select, [role=dialog] input",
              ),
            ].flatMap((el) => {
              const box = el.getBoundingClientRect();
              return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.outerHTML] : [];
            }),
          }));
          expect(layout, name).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(violations.map((v) => v.id)).toEqual([]);
          await proof(page, `prices-${name}-${width}-${colorScheme}`);
        };
        await control("car-prices", { change: { trim: BASE, market: "QX", amount: 131000 } });
        await open(page, OPS, `/catalogue?car=${VELA}`);
        await panel(page).getByText("1 earlier price").click();
        await check("car");
        await panel(page).getByRole("button", { name: "Change the price of Base in QX" }).click();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Save" })
          .scrollIntoViewIfNeeded();
        await check("dialog");
      });
    });
  }
}
