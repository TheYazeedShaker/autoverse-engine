// Changing typed costs and exchange rates on the Finance page (A22, editing step 2) in a real browser, against the
// built admin and the contract fake with admin-mutate's own handler: add, change, remove, a fixed cost that comes
// back, a month's rate, somebody else first, a lost answer, who is offered it, the kill path, and axe with the
// layout at 390, 768 and 1440 px in both themes. Made-up figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const FINANCE = staffEmail("finance");
const costs = (page: Page) => page.getByRole("region", { name: "Typed costs", exact: true });
const rates = (page: Page) => page.getByRole("region", { name: "Exchange rates", exact: true });
const open = async (page: Page, who = FINANCE) => {
  await page.context().clearCookies();
  await signInFully(page, who);
  await page.goto("/finance");
};

/** The form's button, then what it says back, then the button that sends it. */
const say = async (page: Page, words: string | RegExp, button: string) => {
  await page.getByRole("dialog").getByRole("button", { name: "Continue" }).click();
  const sure = page.getByRole("alertdialog");
  await expect(sure).toContainText(words);
  await sure.getByRole("button", { name: button }).click();
};
const thisMonth = () =>
  new Date().toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "Africa/Cairo",
  });
const writes = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;

test.beforeEach(async () => {
  await control("reset");
  await control("finance", { enabled: true, edit: true });
  await control("clients", { enabled: true });
});

test("a cost is added for a client, changed and removed", async ({ page }) => {
  await open(page);
  await costs(page).getByRole("button", { name: "Add a cost" }).click();
  const add = page.getByRole("dialog", { name: "Add a cost" });
  await add.getByRole("textbox", { name: "Amount" }).fill("12.345");
  await add.getByRole("button", { name: "Continue" }).click();
  await expect(add.getByText("Write an amount, like 1234.50.")).toBeVisible();
  await add.getByRole("textbox", { name: "Amount" }).fill("1,234.50");
  await add.getByRole("combobox", { name: "What for" }).selectOption("Domains");
  await add.getByRole("combobox", { name: "For a client" }).selectOption("Fixture Motors");
  await add.getByRole("textbox", { name: "Note" }).fill("Two names");
  // Said back first: the amount, its currency and the month. Going back keeps what was typed.
  await add.getByRole("button", { name: "Continue" }).click();
  const sure = page.getByRole("alertdialog", { name: "Add this cost?" });
  await expect(sure).toContainText(`$1,234.50 in US dollars, in ${thisMonth()}. For: Domains.`);
  await expect(sure).toContainText("For Fixture Motors.");
  await sure.getByRole("button", { name: "Cancel" }).click();
  expect(await writes("admin_save_cost")).toBe(0);
  await expect(add.getByRole("textbox", { name: "Amount" })).toHaveValue("1,234.50");
  await say(page, "$1,234.50", "Add a cost");
  await expect(costs(page).getByText("Saved.")).toBeVisible();
  const line = costs(page).getByRole("listitem").filter({ hasText: "Domains" });
  await expect(line).toContainText("$1,234.50");
  await expect(line).toContainText("Fixture Motors · Two names");

  await line.getByRole("button", { name: /^Change Domains/ }).click();
  const change = page.getByRole("dialog", { name: "Change a cost" });
  await change.getByRole("textbox", { name: "Amount" }).fill("900");
  await change.getByRole("checkbox", { name: "It repeats every month" }).click();
  await say(page, /\$900 in US dollars.*Before: \$1,234\.50/, "Save");
  await expect(line).toContainText("$900");
  await expect(line).toContainText("every month");
  await line.getByRole("button", { name: /^Remove Domains/ }).click();
  await expect(page.getByRole("alertdialog")).toContainText(
    `$900 no longer counts in ${thisMonth()}.`,
  );
  expect(await writes("admin_remove_cost")).toBe(0);
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove it" }).click();
  await expect(line).toHaveCount(0);
});

test("a fixed cost that comes back tonight says so before it is removed", async ({ page }) => {
  await open(page);
  await costs(page)
    .getByRole("button", { name: /^Remove Railway/ })
    .first()
    .click();
  await expect(page.getByRole("alertdialog")).toContainText("comes back tonight");
  // What is read by itself is never offered.
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(costs(page).getByText("Anthropic", { exact: true })).toHaveCount(0);
});

test("a month's rate is set and changed", async ({ page }) => {
  await open(page);
  const first = rates(page).getByRole("listitem").first();
  await expect(first).toContainText("No rate");
  await first.getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Pounds for one dollar" }).fill("0");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByText(/^Write a rate above 0/)).toBeVisible();
  await dialog.getByRole("textbox", { name: "Pounds for one dollar" }).fill("51.5");
  await say(page, `One US dollar is 51.5 Egyptian pounds in ${thisMonth()}.`, "Save");
  await expect(first).toContainText("51.5");
});

test("somebody else first, not deployed yet, and a lost answer each say so", async ({ page }) => {
  await open(page);
  const last = rates(page).getByRole("listitem").nth(1);
  await expect(last).toContainText("50.25");
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 10);
  await control("finance", {
    other: {
      name: "admin_set_fx_rate",
      args: { p_month: month, p_usd_to_egp: 52, p_note: null, p_expected_usd_to_egp: 50.25 },
    },
  });
  await last.getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Pounds for one dollar" }).fill("49");
  await say(page, "Before: 50.25.", "Save");
  const sure = page.getByRole("alertdialog");
  await expect(sure.getByRole("alert")).toContainText("Somebody else changed this first");
  await sure.getByRole("button", { name: "Cancel" }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(last).toContainText("52");
  await costs(page).getByRole("button", { name: "Add a cost" }).click();
  await dialog.getByRole("textbox", { name: "Amount" }).fill("5");
  await control("admin-mutate", { mode: "missing" });
  await say(page, "$5 in US dollars", "Add a cost");
  await expect(sure.getByRole("alert")).toContainText("isn't switched on yet");
  await control("admin-mutate", { mode: "drop" });
  await sure.getByRole("button", { name: "Add a cost" }).click();
  await expect(sure.getByRole("alert")).toContainText("couldn't confirm");
  // Nobody knows whether it was saved, so it can't be sent again from here: only closed.
  await expect(sure.getByRole("button", { name: "Add a cost" })).toHaveCount(0);
  await sure.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("an advisor is offered no change, and switched off nobody is", async ({ page }) => {
  await open(page, staffEmail("advisor"));
  await expect(page.getByRole("region", { name: "What it costs to run" })).toBeVisible();
  await expect(costs(page)).toHaveCount(0);
  await control("finance", { edit: false });
  const before = (await requestLog()).filter((r) => r.path.endsWith("fx_rates")).length;
  await open(page);
  await expect(page.getByRole("region", { name: "What it costs to run" })).toBeVisible();
  await expect(costs(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Costs in the current admin/ })).toBeVisible();
  expect((await requestLog()).filter((r) => r.path.endsWith("fx_rates")).length).toBe(before);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the panels and both forms, ${colorScheme}: fit, 44 px targets, axe finds nothing`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await open(page);
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const [shot, form] of [
        ["page", null],
        ["add", "Add a cost"],
        ["sure", "Add a cost"],
        ["rate", /^Change the rate/],
      ] as const) {
        await page.goto("/finance");
        await expect(costs(page)).toBeVisible();
        if (form) await page.getByRole("button", { name: form }).first().click();
        if (shot === "sure") {
          await page.getByRole("textbox", { name: "Amount" }).fill("1234.50");
          await page.getByRole("button", { name: "Continue" }).click();
          await expect(page.getByRole("alertdialog")).toBeVisible();
        }
        await proof(page, `finance-edit-${shot}-${width}-${colorScheme}`);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [
            ...document.querySelectorAll(
              ":is(main, [role=dialog], [role=alertdialog]) :is(a, button:not([role=checkbox]), select, summary)",
            ),
          ]
            .map((el) => [el.textContent, el.getBoundingClientRect()] as const)
            .filter(([, b]) => b.width > 1 && (b.width < 44 || b.height < 44))
            .map(([text]) => text),
        }));
        expect.soft(layout, `${shot} ${width}`).toEqual({ overflows: false, small: [] });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect
          .soft(
            violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
            `${shot} ${width}`,
          )
          .toEqual([]);
      }
    }
  });
}
