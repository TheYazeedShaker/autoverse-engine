// The forms for a client's contract, charges, exceptions and top-ups (A15, behind admin_contracts_edit): each change
// is asked first, with what it does to the client; who gets which; and what is said when something is refused.
// Fixture clients only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const SALES = staffEmail("sales");
const FINANCE = staffEmail("finance");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const dialog = (page: Page) => page.locator('[role="dialog"], [role="alertdialog"]');
const press = (page: Page, name: string) =>
  dialog(page).getByRole("button", { name, exact: true }).click();
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const open = (page: Page, id: string, tab = "plan") =>
  page.goto(`/clients?client=${id}&tab=${tab}`);
const said = (page: Page, what: string) =>
  dialog(page)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: what }) });
const calls = async (fn: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(fn) && r.method === "POST").length;

test.beforeEach(async () => {
  await control("reset");
  await control("clients", { enabled: true, edit: true, contracts: true });
});

test("a contract is changed only after what it does was shown; Cancel goes back to the filled form", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly);
  const contract = region(page, "Contract");
  await button(page, "Change the contract").click();
  await expect(dialog(page)).toContainText("Only the owner sets the agreed price.");
  await expect(dialog(page)).toContainText("These notes mention an amount");
  await dialog(page).getByLabel("Plan").selectOption("starter");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Save these changes for Fixture Motors?");
  await expect(said(page, "Tokens it is given")).toContainText("5,000 a year");
  await expect(said(page, "Tokens it is given")).toContainText("0 a year");
  await expect(said(page, "Models online")).toContainText("2");
  await press(page, "Cancel");
  await expect(dialog(page).getByLabel("Plan")).toHaveValue("starter");
  // Behind an open dialog the page has no roles.
  await expect(page.locator("main")).toContainText("Growth");
  await press(page, "Continue");
  await press(page, "Save");
  await expect(page.getByText("The contract was changed.")).toBeVisible();
  await expect(contract).toContainText("Starter");

  // The same again is nothing, and nothing is asked.
  await button(page, "Change the contract").click();
  await press(page, "Continue");
  await expect(page.getByText("Nothing was changed.")).toBeVisible();
});

test("a trial gets no contract's end, and runs only after its billing was said", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await open(page, CLIENT_IDS.trial);
  await button(page, "Change the contract").click();
  await expect(dialog(page)).toContainText("never becomes a contract by itself");
  await expect(dialog(page).getByLabel("Last day", { exact: true })).toHaveCount(0);
  await dialog(page).getByLabel("How it stands").selectOption("active");
  await expect(dialog(page).getByLabel("The trial's last day")).toHaveCount(0);
  await expect(dialog(page).getByLabel("Last day", { exact: true })).toBeVisible();
  await dialog(page).getByLabel("Agreed price a month, in USD").fill("1,250.5");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("The agreed price becomes $1,250.50 a month.");
  await expect(said(page, "Contract")).toContainText("Running");
  await expect(dialog(page)).toContainText("From then on it is billed.");
  await press(page, "Save");
  await expect(region(page, "Contract")).toContainText("$1,250.50 a month");
});

test("paused says that the client can still use N-Gen", async ({ page }) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly);
  await button(page, "Change the contract").click();
  await dialog(page).getByLabel("How it stands").selectOption("paused");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("its people can still use N-Gen");
});

test("a contract is added, and ended by typing the client's name", async ({ page }) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.nothing);
  await button(page, "Add a contract").click();
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Choose a plan.");
  await expect(dialog(page).getByLabel("Plan")).toBeFocused();
  await expect(dialog(page).getByLabel("The trial's last day")).not.toHaveValue("");
  await dialog(page).getByLabel("Plan").selectOption("growth");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Give New Cars this contract?");
  await expect(said(page, "Contract")).toContainText("No contract");
  await press(page, "Add a contract");
  await expect(page.getByText("The contract was added.")).toBeVisible();

  await button(page, "End the contract").click();
  await dialog(page).getByLabel("Type New Cars to end its contract").fill("new cars");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("That isn't the client's name.");
  await dialog(page).getByLabel("Type New Cars to end its contract").fill("New Cars");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("N-Gen takes no new work from this client.");
  await press(page, "End the contract");
  await expect(page.getByText("The contract was ended.")).toBeVisible();
  await expect(region(page, "Contract")).toContainText("No contract is running.");
});

test("charges: added, changed, removed; on an invoice only the last day; an amount is the owner's", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly);
  const lines = region(page, "What else it pays for");
  await expect(lines.getByText("Only the owner").first()).toBeVisible();
  await expect(button(page, /^Remove:/)).toHaveCount(0);
  await button(page, "Add a charge").click();
  await expect(dialog(page)).toContainText("It has no price until the owner sets one");
  await dialog(page).getByLabel("What it is").fill("Extra car");
  await press(page, "Add a charge");
  await expect(page.getByText("The charge was added.")).toBeVisible();
  await expect(lines).toContainText("Extra car");

  await signInFully(page, OWNER);
  await open(page, CLIENT_IDS.yearly);
  await button(page, "Change: Extra car").click();
  await dialog(page).getByLabel("Price each, in USD").fill("55");
  await press(page, "Save");
  await expect(lines).toContainText("$55");
  await button(page, "Last day of: One film").click();
  await expect(dialog(page)).toContainText("It is on an invoice already");
  await expect(dialog(page).getByLabel("Last day", { exact: true })).toBeVisible();
  await expect(dialog(page).locator("input, select")).toHaveCount(1);
  await press(page, "Cancel");
  await expect(button(page, "Remove: One film")).toHaveCount(0);
  await button(page, "Remove: Extra car").click();
  await press(page, "Remove");
  await expect(page.getByText("The charge was removed.")).toBeVisible();
  await expect(lines).not.toContainText("Extra car");
});

test("exceptions: given with a reason, and ended, not deleted", async ({ page }) => {
  await signInFully(page, FINANCE);
  await open(page, CLIENT_IDS.yearly);
  const panel = region(page, "Exceptions to the plan");
  // Finance changes no contract and no charge.
  await expect(button(page, /Change the contract|Add a charge|End the contract/)).toHaveCount(0);
  await button(page, "Add an exception").click();
  await dialog(page).getByRole("combobox", { name: "For" }).selectOption("studio.credits_monthly");
  await expect(dialog(page)).toContainText("The plan says: 5,000.");
  await dialog(page).getByLabel("Set to").fill("9,000");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Write why.");
  await dialog(page).getByLabel("Why").fill("Promised in March");
  await press(page, "Continue");
  await expect(said(page, "Tokens it is given")).toContainText("9,000 a year");
  await press(page, "Save");
  await expect(page.getByText("The exception was saved.")).toBeVisible();
  await expect(panel).toContainText("Promised in March");
  await button(page, "End the exception: Credits a month").click();
  await press(page, "Continue");
  await press(page, "End");
  await expect(page.getByText("The exception was ended.")).toBeVisible();
  await expect(panel).toContainText("Promised in March");
  await expect(button(page, "End the exception: Credits a month")).toHaveCount(0);
});

test("top-ups: the client and the amount are said; a wrong one is taken back by a second entry", async ({
  page,
}) => {
  await signInFully(page, FINANCE);
  await open(page, CLIENT_IDS.yearly, "studio");
  const panel = region(page, "Top-ups");
  await button(page, "Add a top-up").click();
  await dialog(page).getByLabel("Size").selectOption("50000");
  await expect(dialog(page).getByLabel("Price, in USD")).toHaveValue("1350");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Give Fixture Motors 50,000 tokens for $1,350?");
  await press(page, "Add a top-up");
  await expect(page.getByText("The top-up was added.")).toBeVisible();
  await expect(panel).toContainText("50,000");

  await button(page, /^Take back: 50,000 tokens/).click();
  await dialog(page).getByLabel("Tokens to take back").fill("50001");
  await dialog(page).getByLabel("Why").fill("Typed twice");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Write a whole number, up to 50,000.");
  await dialog(page).getByLabel("Tokens to take back").fill("50000");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText(
    "Take back 50,000 tokens and $1,350 from Fixture Motors?",
  );
  await press(page, "Take back");
  await expect(page.getByText("It was taken back.")).toBeVisible();
  // Both stay, and neither can be taken back again.
  await expect(panel.getByRole("table")).toContainText("-50,000");
  await expect(panel.getByRole("table")).toContainText("Takes back an earlier one");
  await expect(button(page, /^Take back: -?50,000/)).toHaveCount(0);

  // Not on a trial.
  await open(page, CLIENT_IDS.openTrial, "studio");
  await expect(panel).toContainText("only while the contract is running or late paying");
  await expect(button(page, "Add a top-up")).toHaveCount(0);
});

test("somebody else saved first: refused, also on a second press", async ({ page }) => {
  await signInFully(page, SALES);
  await open(page, CLIENT_IDS.yearly);
  await button(page, "Change the contract").click();
  await dialog(page).getByLabel("Plan").selectOption("starter");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Save these changes for Fixture Motors?");
  await control("clients", { touchContract: CLIENT_IDS.yearly });
  for (let i = 0; i < 2; i++) {
    await press(page, "Save");
    await expect(dialog(page)).toContainText("Somebody else changed this client's contract");
  }
  await press(page, "Cancel");
  await press(page, "Continue");
  await expect(dialog(page)).toContainText("Somebody else changed this client's contract");
  await press(page, "Cancel");
  await expect(region(page, "Contract")).toContainText("Growth");
});

test("who changes neither gets the page as it was, and nothing is asked", async ({ page }) => {
  await signInFully(page, staffEmail("advisor"));
  for (const tab of ["plan", "studio"]) {
    await open(page, CLIENT_IDS.yearly, tab);
    await expect(page.getByRole("heading", { level: 2, name: "Fixture Motors" })).toBeVisible();
    // A panel's help is a button too.
    await expect(
      page.getByRole("main").getByRole("button", {
        name: /^(Add|Change|End|Last day|Remove|Take back)/,
      }),
    ).toHaveCount(0);
  }
  expect(await calls("/admin_contract_to_edit")).toBe(0);
});

test("the kill path, a database without the functions, one that is down, and an archived client", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await control("clients", { contracts: false });
  await open(page, CLIENT_IDS.yearly);
  await expect(region(page, "Contract")).toContainText("Growth");
  await expect(button(page, "Change the contract")).toHaveCount(0);
  expect(await calls("/admin_contract_to_edit")).toBe(0);
  await control("clients", { contracts: true, contractMode: "missing" });
  await page.reload();
  await expect(region(page, "Contract")).toContainText("Growth");
  await expect(button(page, "Change the contract")).toHaveCount(0);
  await expect(page.getByText("couldn't be loaded")).toHaveCount(0);
  await control("clients", { contractMode: "down" });
  await page.reload();
  await expect(page.getByText("What can be changed here couldn't be loaded")).toBeVisible();
  await control("clients", { contractMode: "normal" });
  await open(page, CLIENT_IDS.left);
  await expect(region(page, "Contract")).toContainText("This client is archived");
  await expect(button(page, /Add a contract|Add an exception/)).toHaveCount(0);

  // Switched off while a form is open: nothing is saved.
  await open(page, CLIENT_IDS.yearly);
  await button(page, "Change the contract").click();
  await dialog(page).getByLabel("Plan").selectOption("starter");
  await control("clients", { contracts: false });
  await press(page, "Continue");
  await expect(button(page, "Change the contract")).toHaveCount(0);
  await expect(region(page, "Contract")).toContainText("Growth");
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("the forms fit, targets are 44 px and axe finds nothing", async ({ page }) => {
        test.slow();
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OWNER);
        const check = async (name: string) => {
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          ).toBeLessThanOrEqual(0);
          const wide = await dialog(page).evaluateAll((all) =>
            all.some((el) => el.scrollWidth > el.clientWidth),
          );
          expect(wide, `${name} scrolls sideways`).toBe(false);
          const small = await page
            .locator('main button:visible, [role="dialog"] button:visible')
            .evaluateAll((all) =>
              all
                .filter(
                  (el) =>
                    el.getAttribute("role") !== "checkbox" &&
                    el.getBoundingClientRect().height < 43.5,
                )
                .map((el) => el.textContent),
            );
          expect(small).toEqual([]);
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(violations.map((v) => v.id)).toEqual([]);
          await proof(page, `contracts-edit-${name}-${width}-${colorScheme}`);
        };
        await open(page, CLIENT_IDS.yearly);
        await expect(button(page, "Change the contract")).toBeVisible();
        await check("plan");
        await button(page, "Change the contract").click();
        await check("form");
        await dialog(page).getByLabel("Plan").selectOption("starter");
        await press(page, "Continue");
        await expect(said(page, "Contract").or(said(page, "Tokens it is given"))).toBeVisible();
        await check("question");
        await press(page, "Cancel");
        await press(page, "Cancel");
        await button(page, "End the contract").click();
        await dialog(page).getByRole("textbox").fill("Fixture Motors");
        await press(page, "Continue");
        await expect(dialog(page)).toContainText("takes no new work");
        await check("end");
        await press(page, "Cancel");
        await press(page, "Cancel");
        await button(page, "Change: Alpha 01").click();
        await check("charge");
        await press(page, "Cancel");
        await button(page, "Add an exception").click();
        await dialog(page)
          .getByRole("combobox", { name: "For" })
          .selectOption("configurator.cars_max");
        await check("exception");
        await press(page, "Cancel");
        await open(page, CLIENT_IDS.yearly, "studio");
        await expect(button(page, "Add a top-up")).toBeVisible();
        await check("topups");
        await button(page, "Add a top-up").click();
        await dialog(page).getByLabel("Size").selectOption("10000");
        await check("topup");
        await press(page, "Continue");
        await expect(said(page, "Tokens left now")).toBeVisible();
        await check("topup-question");
        await press(page, "Cancel");
        await press(page, "Cancel");
        await button(page, /^Take back: 8,123/).click();
        await check("take-back");
      });
    });
