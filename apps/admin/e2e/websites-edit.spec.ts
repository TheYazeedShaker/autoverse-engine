// Allowing and blocking a website on Where it's shown (A17), in a real browser against the built admin and the
// contract fake of the configurator server: each change from the tables and by typing a name, somebody else first,
// a server that says no or nothing, who is offered it, the kill path, and axe with the layout at 390, 768 and
// 1440 px in both themes. Made-up websites only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const SHOWN = "Websites showing our cars";
const LISTS = "Allowed, blocked and turned away";
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const row = (page: Page, table: string, name: string) =>
  region(page, table).getByRole("row").filter({ hasText: name });
const press = (page: Page, table: string, name: string) =>
  region(page, table).getByRole("button", { name, exact: true }).first().click();
const sure = (page: Page) => page.getByRole("alertdialog");
const sent = async () =>
  (await requestLog()).filter((r) => r.path === "/api/internal/site-lists").length;

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true });
  await control("live", { distribution: true, edit: true });
});

test("a website on no list is allowed, then blocked, then unblocked, each after a question", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/distribution");
  await expect(page.getByRole("link", { name: /current admin/ })).toHaveCount(0);
  const stranger = row(page, SHOWN, "news.stranger.example.test");
  await expect(stranger).toContainText("On no list");

  await press(page, SHOWN, "Allow news.stranger.example.test");
  await expect(sure(page)).toContainText("Allow news.stranger.example.test?");
  await sure(page).getByRole("button", { name: "Cancel" }).click();
  expect(await sent()).toBe(0);
  await expect(
    region(page, SHOWN).getByRole("button", { name: "Allow news.stranger.example.test" }).first(),
  ).toBeFocused();

  await press(page, SHOWN, "Allow news.stranger.example.test");
  await sure(page).getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page.getByText("news.stranger.example.test is allowed.")).toBeVisible();
  await expect(stranger).toContainText("Allowed");

  await press(page, SHOWN, "Block news.stranger.example.test");
  await expect(sure(page)).toContainText("It opened our cars 600 times in the last 30 days.");
  await sure(page).getByRole("button", { name: "Block", exact: true }).click();
  await expect(stranger).toContainText("Blocked");
  await expect(row(page, LISTS, "news.stranger.example.test")).toContainText("Blocked");

  await press(page, LISTS, "Unblock news.stranger.example.test");
  await expect(sure(page)).toContainText("still on the allowed list");
  await sure(page).getByRole("button", { name: "Unblock", exact: true }).click();
  await expect(stranger).toContainText("Allowed");

  await press(page, LISTS, "Stop allowing news.stranger.example.test");
  await sure(page).getByRole("button", { name: "Stop allowing", exact: true }).click();
  await expect(stranger).toContainText("On no list");
  // Who did it goes with each: the name on their profile.
  const { changedBy } = (await control("live")) as { changedBy: string[] };
  expect(changedBy).toEqual(Array(4).fill("Fixture superadmin"));
});

test("a website is added by its name: read, checked, then asked about", async ({ page }) => {
  await signInFully(page, OWNER, "/distribution");
  await page.getByRole("button", { name: "Add a website" }).click();
  const add = page.getByRole("dialog", { name: "Add a website" });
  const name = add.getByRole("textbox", { name: "Website" });
  for (const [typed, why] of [
    ["shop", "Write the website's name, like example.com."],
    ["worse.example.test", "It is blocked. Unblock it in the list first."],
    ["kestrane.example.test", "It is on that list already."],
    ["example.test", "This is one of our own addresses."],
  ] as const) {
    await name.fill(typed);
    await add.getByRole("button", { name: "Continue" }).click();
    await expect(add.getByText(why)).toBeVisible();
  }
  await name.fill("https://www.bad-copy.example.org/cars");
  await add.getByRole("combobox", { name: "What to do" }).selectOption("Block it");
  await add.getByRole("button", { name: "Continue" }).click();
  await expect(sure(page)).toContainText("Block bad-copy.example.org?");
  expect(await sent()).toBe(0);
  await sure(page).getByRole("button", { name: "Block", exact: true }).click();
  await expect(row(page, LISTS, "bad-copy.example.org")).toContainText("Blocked");
});

test("somebody else first, not switched on there, not saved, and no answer each say so", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/distribution");
  const open = async () => {
    await press(page, LISTS, "Block lumora.example.test");
    await sure(page).getByRole("button", { name: "Block", exact: true }).click();
  };
  for (const [websites, why] of [
    ["off", "This isn't switched on yet."],
    ["missing", "This isn't switched on yet."],
    ["not_saved", "It couldn't be saved just now."],
  ] as const) {
    await control("live", { websites });
    await open();
    await expect(sure(page).getByRole("alert")).toContainText(why);
    await sure(page).getByRole("button", { name: "Cancel" }).click();
  }
  await control("live", { websites: "lost" });
  await open();
  await expect(sure(page).getByRole("alert")).toContainText("we don't know if it was saved");
  // Nobody knows whether it was saved, so it can't be sent again from here: only closed.
  await expect(sure(page).getByRole("button", { name: "Block", exact: true })).toHaveCount(0);
  await sure(page).getByRole("button", { name: "Close" }).click();

  await control("live", {
    websites: "on",
    other: {
      change: "stop_allowing",
      website: "lumora.example.test",
      was: { allowed: true, blocked: false },
      by: null,
    },
  });
  await open();
  await expect(sure(page).getByRole("alert")).toContainText("Somebody else changed this website");
  await sure(page).getByRole("button", { name: "Cancel" }).click();
  await expect(row(page, LISTS, "lumora.example.test")).toHaveCount(0);
});

test("who may only look is offered nothing; switched off, the current admin's button is back", async ({
  page,
}) => {
  await signInFully(page, staffEmail("sales"), "/distribution");
  await expect(region(page, SHOWN)).toBeVisible();
  const offered = page.getByRole("button", { name: /^(Allow|Block|Unblock|Stop|Add a website)/ });
  await expect(offered).toHaveCount(0);

  await control("live", { edit: false });
  await page.context().clearCookies();
  await signInFully(page, OWNER, "/distribution");
  await expect(page.getByRole("link", { name: /^Allow or block\. Opens/ })).toBeVisible();
  await expect(offered).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the page and both dialogs, ${colorScheme}: fit, 44 px targets, axe finds nothing`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await signInFully(page, OWNER, "/distribution");
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const [shot, button] of [
        ["page", null],
        ["add", "Add a website"],
        ["sure", "Stop allowing lumora.example.test"],
      ] as const) {
        await page.goto("/distribution");
        await expect(region(page, SHOWN)).toBeVisible();
        if (button)
          await page
            .getByRole("button", { name: button, exact: true })
            .filter({ visible: true })
            .first()
            .click();
        await proof(page, `websites-edit-${shot}-${width}-${colorScheme}`);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [
            ...document.querySelectorAll(
              ":is(main, [role=dialog], [role=alertdialog]) :is(a, button, select, summary)",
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
            violations.map((v) => v.id),
            `${shot} ${width}`,
          )
          .toEqual([]);
      }
    }
  });
}
