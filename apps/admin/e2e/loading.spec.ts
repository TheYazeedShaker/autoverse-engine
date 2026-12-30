// What a press shows before the server has answered: the menu, a tab, a filter, a period, the market and
// Refresh, with the page's answer held back in the browser. The shell stays the very same elements, the guard
// still runs for every move, and with reduced motion nothing moves. Made-up data only.
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const main = (page: Page) => page.getByRole("main");
const menu = (page: Page) => page.getByRole("navigation", { name: "Admin areas" });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const line = (page: Page) => page.locator("[data-going-line]");

/** Holds back every answer the app asks for while moving, until the returned function is called. */
async function hold(page: Page): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>((done) => (release = done));
  await page.route(
    (url) => url.pathname !== "/sign-in" && !url.pathname.startsWith("/_next"),
    async (route) => {
      const asked = route.request().headers();
      if (asked.rsc || asked["next-action"]) await released;
      await route.continue();
    },
  );
  return () => release();
}

/** Marks the shell's own elements, to know later that they are still the same ones. */
const markShell = (page: Page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll("aside, header"))
      (el as HTMLElement & { same?: true }).same = true;
  });
const shellIsSame = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("aside, header")].every(
      (el) => (el as HTMLElement & { same?: true }).same === true,
    ),
  );

test.beforeEach(async () => {
  await control("reset");
  for (const on of [
    "top-bar",
    "overview",
    "clients",
    "finance",
    "system",
    "analytics",
    "changes-flag",
  ])
    await control(on, { enabled: true });
  await control("cars", { enabled: true });
});

test("the menu: the next page's name and shape at once, in the same shell", async ({ page }) => {
  await signInFully(page, OWNER, "/clients");
  await expect(page.getByRole("link", { name: "Fixture Motors" }).first()).toBeVisible();
  await markShell(page);
  const release = await hold(page);
  const finance = menu(page).getByRole("link", { name: "Finance" });
  await finance.click();
  await expect(title(page)).toHaveText("Finance", { timeout: 500 });
  await expect(finance).toHaveAttribute("data-next", "");
  await expect(main(page).getByRole("status").filter({ hasText: "Loading Finance…" })).toHaveCount(
    1,
  );
  await expect(main(page)).toHaveAttribute("aria-busy", "true");
  await expect(line(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Fixture Motors" })).toHaveCount(0);
  await proof(page, "loading-finance-1280");
  // Another press while it loads: the newest one is shown.
  await menu(page).getByRole("link", { name: "System" }).click();
  await expect(title(page)).toHaveText("System");
  release();
  await expect(page).toHaveURL(/\/system$/);
  await expect(main(page)).toHaveAttribute("aria-busy", "false");
  await expect(line(page)).toHaveCount(0);
  await expect(menu(page).getByRole("link", { name: "System" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(await shellIsSame(page)).toBe(true);
  await page.goBack();
  await expect(title(page)).toHaveText("Clients");
  expect(await shellIsSame(page)).toBe(true);
});

test("a tab, a period, a form and Refresh: the page stays and says it is busy", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/analytics");
  await expect(page.getByRole("region").first()).toBeVisible();
  for (const press of [
    () => page.getByRole("link", { name: "7 days" }).click(),
    () => page.getByRole("button", { name: "Refresh" }).click(),
    async () => {
      await page.locator("summary").first().click();
      await page.getByRole("button", { name: "Show", exact: true }).click();
    },
  ]) {
    await expect(main(page)).toHaveAttribute("aria-busy", "false");
    const release = await hold(page);
    await press();
    await expect(main(page)).toHaveAttribute("aria-busy", "true", { timeout: 500 });
    await expect(line(page)).toBeVisible();
    await expect(title(page)).toHaveText("Analytics");
    await expect(page.getByRole("region").first()).toBeVisible();
    release();
    await expect(main(page)).toHaveAttribute("aria-busy", "false");
    await page.unrouteAll({ behavior: "wait" });
  }
  await page.goto("/system");
  const release = await hold(page);
  const tab = page.getByRole("link", { name: "Alerts", exact: true });
  await tab.click();
  await expect(tab.locator("[data-going]")).toHaveCount(1);
  await expect(main(page)).toHaveAttribute("aria-busy", "true");
  await proof(page, "loading-tab-1280");
  release();
  await expect(page).toHaveURL(/tab=alerts/);
  await expect(tab.locator("[data-going]")).toHaveCount(0);
});

test("the market: the page says it is busy until it follows", async ({ page }) => {
  await signInFully(page, OWNER, "/clients");
  await expect(page.getByRole("link", { name: "Fixture Motors" }).first()).toBeVisible();
  const release = await hold(page);
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QX" }).click();
  await expect(main(page)).toHaveAttribute("aria-busy", "true");
  release();
  await expect(main(page)).toHaveAttribute("data-market", "QX");
  await expect(main(page)).toHaveAttribute("aria-busy", "false");
});

test("the guard still decides every move, whatever the shell shows", async ({ page }) => {
  await signInFully(page, OWNER, "/clients");
  await expect(menu(page).getByRole("link", { name: "Finance" })).toBeVisible();
  await control("profile", { email: OWNER, changes: { active: false } });
  await menu(page).getByRole("link", { name: "Finance" }).click();
  await expect(page).toHaveURL(/\/signed-out/);
  await expect(menu(page)).toHaveCount(0);
});

test("the bell follows from page to page, and moving never reads the menu's things again", async ({
  page,
}) => {
  const asked = async (what: RegExp) =>
    (await requestLog()).filter((r) => what.test(r.path)).length;
  await signInFully(page, OWNER, "/clients");
  const bell = page.getByRole("button", { name: /^Alerts, \d+ not read$/ });
  await expect(bell).toBeVisible();
  const before = await asked(/admin_ops_alerts$/);
  await menu(page).getByRole("link", { name: "Changes" }).click();
  await expect(page).toHaveURL(/\/changes$/);
  await expect.poll(() => asked(/admin_ops_alerts$/)).toBe(before + 1);
  await expect(bell).toBeVisible();
  // From the search too: the page is on its way once the search has closed.
  const release = await hold(page);
  await page.keyboard.press("/");
  await page.getByRole("combobox").fill("system");
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("System");
  await expect(main(page)).toHaveAttribute("aria-busy", "true");
  release();
  await expect(page).toHaveURL(/\/system$/);
  await expect(main(page)).toHaveAttribute("aria-busy", "false");
});

test("a page asked for by its address is refused with a real redirect", async ({ page }) => {
  await signInFully(page, staffEmail("sales"), "/clients");
  const answer = await page.request.get("/finance", { maxRedirects: 0 });
  expect(answer.status()).toBe(307);
  expect(answer.headers().location).toMatch(/\/no-access$/);
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height } });
    test("a page's shape fits, stands still with reduced motion, and its content doesn't jump", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await signInFully(page, OWNER, "/clients");
      await expect(page.getByRole("link", { name: "Fixture Motors" }).first()).toBeVisible();
      const release = await hold(page);
      if (width < 768) await page.getByRole("button", { name: "Menu" }).click();
      await menu(page).getByRole("link", { name: "Catalogue" }).click();
      await expect(title(page)).toHaveText("Catalogue");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(
        await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          moving: document.getAnimations().length,
        })),
      ).toEqual({ overflows: false, moving: 0 });
      await proof(page, `loading-catalogue-${width}`);
      // Held back: moving inside the app, never the browser loading a whole page.
      await expect(page).toHaveURL(/\/clients$/);
      await expect(main(page)).toHaveAttribute("aria-busy", "true");
      await expect(page.getByRole("link", { name: "Lumora" })).toHaveCount(0);
      const top = await title(page).boundingBox();
      release();
      await expect(page).toHaveURL(/\/catalogue$/);
      await expect(main(page)).toHaveAttribute("aria-busy", "false");
      await expect(page.getByRole("link", { name: "Lumora" }).first()).toBeVisible();
      expect(await title(page).boundingBox()).toEqual(top);
    });
  });
}
