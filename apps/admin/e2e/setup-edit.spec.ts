// Changing a car's Setup and Interactions (A12) in a real browser, against the built admin and the contract
// fake with admin-mutate's own handler: values, marks dragged and moved with the keys, versions, putting one
// back, each way a save can fail, who is offered what, the kill path, and the forms with axe at 390, 768 and
// 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [OPS, VIEWER] = [staffEmail("ops"), staffEmail("read_only")];
const ID = "ca400000-0000-4000-8000-000000000002";
const view = (tab: string, side = "QX") => `/catalogue?car=${ID}&tab=${tab}&side=${side}`;
const form = (tab: string, side = "QX") => `${view(tab, side)}&edit=1`;
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Save and make live" });
const versions = (page: Page) => region(page, "Saved versions").getByRole("listitem");
interface Live {
  ui: Record<string, unknown>;
  interactions: { id: string; positions: { frame: number; x: number; y: number }[] }[];
}
const live = async (car = "lumora/car-2") =>
  ((await control("setup-edit", { car })) as { live: Live }).live;
const sent = async (path: string) => (await requestLog()).filter((r) => r.path === path).length;
const SAVES = "/api/internal/car-settings/save";

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true });
  await control("car-pictures", { enabled: true });
  await control("setup-edit", { enabled: true });
});

test("setup: change, save, and it is live; the version before can be put back", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await page.goto(view("setup"));
  await expect(main(page).getByText("As it is live now.")).toBeVisible();
  await main(page).getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page).toHaveURL(/&edit=1$/);

  await expect(save(page)).toBeDisabled();
  // The configurators don't show a price yet, so this one is locked.
  const price = page.getByRole("checkbox", { name: "Price (not available yet)" });
  await expect(price).toBeDisabled();
  await expect(price).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Brand name", exact: true }).click();
  await page.getByLabel("Starts on picture").fill("0");
  await page.getByLabel("Opens on trim").selectOption("base_line");
  await expect(page.getByText("3 changes")).toBeVisible();
  await save(page).click();
  // What is wrong is said beside it, and nothing is sent.
  await expect(page.getByText("A whole number from 1 to 999.")).toBeVisible();
  await expect(page.getByLabel("Starts on picture")).toBeFocused();
  expect(await sent(SAVES)).toBe(0);
  await page.getByLabel("Starts on picture").fill("20");
  await save(page).click();
  await expect(page.getByText("Saved. It is live.")).toBeVisible();
  await expect(save(page)).toBeDisabled();
  expect((await live()).ui.showBrandName).toBe(false);
  await expect(versions(page)).toHaveCount(2);
  await expect(versions(page).first()).toContainText(/Version 2.*Live now/);
  await expect(versions(page).last()).toContainText(/Version 1: what was live before.*Went live/);

  await page.getByRole("button", { name: "Put back version 1" }).click();
  const question = page.getByRole("alertdialog", { name: "Put version 1 back?" });
  await question.getByRole("button", { name: "Put back" }).click();
  await expect(page.getByText("Put back. It is live.")).toBeVisible();
  expect((await live()).ui.showBrandName).toBe(true);
  await expect(versions(page).first()).toContainText(/Version 3.*Live now/);
  await expect(page.getByRole("checkbox", { name: "Brand name", exact: true })).toBeChecked();
  // The other market's configurator is untouched, and has no versions.
  await page.goto(form("setup", "QY"));
  await expect(page.getByText("Nothing has been saved here yet.")).toBeVisible();
});

test("interactions: a mark is dragged on the picture, moved with the keys, and typed", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await page.goto(form("interactions"));
  const doors = region(page, "Doors");
  await expect(doors.locator('[data-turn-picture="picture"]')).toHaveCount(2);
  const picture = doors.locator("[data-turn-picture]").first();
  const mark = doors.getByRole("button", { name: /^Doors, move A/ });
  await mark.scrollIntoViewIfNeeded();
  const [box, from] = [await picture.boundingBox(), await mark.boundingBox()];
  if (!box || !from) throw new Error("not drawn");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.3, { steps: 5 });
  await page.mouse.up();
  const across = doors.getByLabel("A: % across");
  const near = async (field: typeof across, want: number) =>
    expect(Math.abs(Number(await field.inputValue()) - want)).toBeLessThan(0.7);
  await near(across, 60);
  await near(doors.getByLabel("A: % down"), 30);

  const before = Number(await across.inputValue());
  await mark.press("ArrowRight");
  await mark.press("Shift+ArrowLeft");
  await near(across, before - 1.8);
  await across.fill("41.5");
  await expect(mark).toHaveAccessibleName(/41\.5% across/);
  // Another picture for B: it is made once the number stands.
  await doors.getByLabel("B: picture").fill("30");
  await expect(doors.getByRole("img", { name: /position B: the car on picture 30/ })).toBeVisible();
  await save(page).click();
  await expect(page.getByText("Saved. It is live.")).toBeVisible();
  const [a, b] = (await live()).interactions[0]?.positions ?? [];
  expect(a?.x).toBe(41.5);
  expect(b).toMatchObject({ frame: 30, x: 23.3 });

  // A button without a film says so, here and on the page to look at.
  const hidden = "Visitors don't see this button: its film is missing.";
  await expect(region(page, "Head lights")).toContainText(hidden);
  await expect(doors.getByText(hidden)).toHaveCount(0);
  await page.goto(view("interactions"));
  await expect(region(page, "Head lights")).toContainText(hidden);
  await control("setup-edit", { mode: "no_films" });
  await page.reload();
  await expect(region(page, "Head lights")).toBeVisible();
  await expect(main(page).getByText(hidden)).toHaveCount(0);
});

const switchOne = async (page: Page) => {
  const box = page.getByRole("checkbox", { name: "Brand name", exact: true });
  const was = await box.isChecked();
  // Right after a load the page may not listen yet, and a click then changes nothing.
  await expect(async () => {
    if ((await box.isChecked()) === was) await box.click();
    await expect(save(page)).toBeEnabled({ timeout: 1_000 });
  }).toPass();
  await save(page).click();
};

test("a save that didn't go through is kept, says why, and can be tried again", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await page.goto(form("setup"));
  for (const [mode, why] of [
    ["plan", /plan doesn't include this.*The plan has no price button/],
    ["not_saved", /couldn't save it just now/],
  ] as const) {
    await control("setup-edit", { mode });
    await switchOne(page);
    await expect(main(page).getByRole("alert").filter({ hasText: why })).toBeVisible();
    await expect(page.getByText(/^Version \d is saved but not live yet\.$/)).toBeVisible();
    expect((await live()).ui.showBrandName).toBe(true);
    await page.reload();
  }
  await proof(page, "setup-edit-pending");
  await control("setup-edit", { mode: "on" });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/is saved but not live yet/)).toHaveCount(0);
  await expect(versions(page).first()).toContainText("Live now");
  expect((await live()).ui.showBrandName).toBe(false);
});

test("no answer: the file is read again, and only what it says is believed", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto(form("setup"));
  await control("setup-edit", { mode: "kept_lost" });
  await switchOne(page);
  await expect(page.getByText("Saved. It is live.")).toBeVisible();
  await expect(versions(page).first()).toContainText("Live now");

  await control("setup-edit", { mode: "lost" });
  const before = await sent(SAVES);
  await switchOne(page);
  await expect(page.getByText(/^No answer came/)).toBeVisible();
  // Sent once, and there is no button to send it a second time.
  expect(await sent(SAVES)).toBe(before + 1);
  await expect(save(page)).toHaveCount(0);

  // Live, but the mark was lost: the page finds it live by what the file says.
  await control("setup-edit", { mode: "unmarked" });
  await page.reload();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/is saved but not live yet/)).toHaveCount(0);
  await expect(versions(page).first()).toContainText("Live now");
});

test("somebody else changed it first: nothing is saved, and the changes stay", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto(form("setup"));
  await expect(save(page)).toBeVisible();
  await control("setup-edit", { change: { car: "lumora/car-2", ui: { showTrim: false } } });
  await switchOne(page);
  await expect(page.getByText(/^The car was changed somewhere else/)).toBeVisible();
  expect(await live()).toMatchObject({ ui: { showBrandName: true, showTrim: false } });
  await expect(page.getByText("1 change", { exact: true })).toBeVisible();
});

test("trying again after a change made elsewhere keeps that change as a version", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await page.goto(form("setup"));
  await control("setup-edit", { mode: "not_saved" });
  await switchOne(page);
  await expect(page.getByText("Version 2 is saved but not live yet.")).toBeVisible();
  await control("setup-edit", {
    mode: "on",
    change: { car: "lumora/car-2", ui: { showTrim: false } },
  });
  await page.reload();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(versions(page).first()).toContainText(/Version 4.*Live now/);
  await expect(versions(page).nth(1)).toContainText("Version 3: what was live before");
  expect((await live()).ui).toMatchObject({ showBrandName: false });
});

test("a car that hasn't moved is edited in today's admin, and says so", async ({ page }) => {
  await signInFully(page, OPS);
  for (const mode of ["today", "off", "down"]) {
    await control("setup-edit", { mode });
    await page.goto(view("interactions"));
    await expect(main(page).getByRole("link", { name: /^Edit in today's admin\. / })).toBeVisible();
    await expect(main(page).getByText("As copied on 29 Dec 2026")).toBeVisible();
    await page.goto(form("setup"));
    await expect(save(page)).toHaveCount(0);
  }
  await control("setup-edit", { mode: "today" });
  await page.reload();
  await expect(page.getByText("This car is still changed in today's admin.")).toBeVisible();
});

test("only who may change the Catalogue; off, nothing of it is there or asked", async ({
  page,
}) => {
  await signInFully(page, VIEWER);
  await page.goto(view("setup"));
  await expect(main(page).getByText("As it is live now.")).toBeVisible();
  await expect(main(page).getByRole("link", { name: /^Edit/ })).toHaveCount(0);
  await page.goto(form("setup"));
  await expect(region(page, "What visitors see")).toBeVisible();
  await expect(main(page).locator("form")).toHaveCount(0);

  await page.context().clearCookies();
  await signInFully(page, OPS);
  await page.goto(form("setup"));
  await expect(save(page)).toBeVisible();
  await control("setup-edit", { enabled: false });
  await switchOne(page);
  // Refused before anything is read or sent, and the page is what it is with the switch off.
  await expect(page.getByText("This car is still changed in today's admin.")).toBeVisible();
  expect(await sent(SAVES)).toBe(0);
  expect((await live()).ui.showBrandName).toBe(true);
  const asked = await sent("/api/internal/car-settings");
  await page.goto(form("setup"));
  await expect(page.getByText("This car is still changed in today's admin.")).toBeVisible();
  await page.goto(view("setup"));
  await expect(main(page).getByRole("link", { name: /^Edit in today's admin\. / })).toBeVisible();
  expect(await sent("/api/internal/car-settings")).toBe(asked);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("both forms fit, targets are 44 px, axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OPS);
        for (const tab of ["setup", "interactions"]) {
          await page.goto(form(tab));
          await expect(save(page)).toBeVisible();
          if (tab === "interactions")
            await expect(page.locator('[data-turn-picture="picture"]')).toHaveCount(4);
          await proof(page, `setup-edit-${tab}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [
              ...document.querySelectorAll(
                "main button:not([role=checkbox]), main a, main select, main input:not([type=checkbox])",
              ),
            ].flatMap((el) => {
              const box = el.getBoundingClientRect();
              const shown = box.width > 0 && box.height > 0;
              return shown && (box.width < 44 || box.height < 44)
                ? [el.outerHTML.slice(0, 80)]
                : [];
            }),
          }));
          expect.soft(layout, tab).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              violations.map(
                (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
              ),
              tab,
            )
            .toEqual([]);
        }
      });
    });
  }
}
