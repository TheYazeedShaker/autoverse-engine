// Deleting a car or a brand from the Catalogue and bringing it back (D8) in a real browser, against the built
// admin and the contract fake with admin-mutate's own handler: the question before each, what stays and why,
// who sees which part, a lost answer, a failed read, the kill path, and axe with the layout at 390, 768 and
// 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [K9, VELA] = ["1", "2"].map((n) => `ca400000-0000-4000-8000-00000000000${n}`);
const BIN = "/catalogue?view=deleted";
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const panel = (page: Page) => part(page, "Delete");
const asked = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;
const open = async (page: Page, role: string, address: string) => {
  await page.context().clearCookies();
  await signInFully(page, staffEmail(role));
  await page.goto(address);
};
const deleteIt = async (page: Page, name: string) => {
  await panel(page)
    .getByRole("button", { name: `Delete ${name}` })
    .click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete it" }).click();
  await expect(page).toHaveURL(/view=deleted$/);
};

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true });
  await control("recycle-bin", { enabled: true });
});

test("a car is deleted after a question, is out of the Catalogue, and is restored", async ({
  page,
}) => {
  await open(page, "ops", `/catalogue?car=${K9}`);
  await panel(page).getByRole("button", { name: "Delete K 9" }).click();
  const question = page.getByRole("alertdialog", { name: "Delete K 9?" });
  await expect(question).toContainText("Its configurator and any brochure stay online");
  await expect(question).toContainText("for at least 30 days");
  await question.getByRole("button", { name: "Cancel" }).click();
  expect(await asked("admin_soft_delete")).toBe(0);
  await deleteIt(page, "K 9");

  const line = part(page, "Cars").getByRole("listitem").filter({ hasText: "K 9" });
  await expect(line).toContainText(/Deleted .* · Kept at least until/);
  await page.goto("/catalogue");
  await expect(page.getByRole("heading", { name: "Vela 3" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "K 9" })).toHaveCount(0);

  await page.getByRole("link", { name: "Recently deleted" }).click();
  await line.getByRole("button", { name: "Restore K 9" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Restored K 9.")).toBeVisible();
  await expect(part(page, "Cars").getByText("No car was deleted.")).toBeVisible();
  await page.goto(`/catalogue?car=${K9}`);
  await expect(panel(page)).toBeVisible();
});

test("a brand goes with its cars, and they come back with it", async ({ page }) => {
  await open(page, "ops", "/catalogue?brand=kestrane");
  await panel(page).getByRole("button", { name: "Delete Kestrane" }).click();
  await expect(page.getByRole("alertdialog")).toContainText(
    "Kestrane and all its cars, in every market",
  );
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete it" }).click();
  await expect(part(page, "Brands").getByRole("listitem")).toContainText("Kestrane");
  // The car wasn't deleted by itself, so it isn't listed; it comes back with its brand.
  await expect(part(page, "Cars").getByText("No car was deleted.")).toBeVisible();
  await page.goto(`/catalogue?car=${K9}`);
  await expect(page.getByText("This car isn't here.", { exact: false })).toBeVisible();
  await page.goto(BIN);
  await part(page, "Brands").getByRole("button", { name: "Restore Kestrane" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Restored Kestrane.")).toBeVisible();
  await page.goto(`/catalogue?car=${K9}`);
  await expect(panel(page)).toBeVisible();
});

test("what is published or live stays, and says why", async ({ page }) => {
  await open(page, "ops", `/catalogue?car=${VELA}`);
  await expect(panel(page)).toContainText("This car is published, so it can't be deleted.");
  await expect(panel(page).getByRole("button")).toHaveCount(0);
  await page.goto("/catalogue?brand=lumora");
  await panel(page).getByRole("button", { name: "Delete Lumora" }).click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Delete it" }).click();
  await expect(question.getByRole("alert")).toContainText("this brand is live", {
    ignoreCase: true,
  });
});

test("each role sees and changes only its own part", async ({ page }) => {
  await open(page, "ops", `/catalogue?car=${K9}`);
  await deleteIt(page, "K 9");
  // Artist: cars, not brands. The deleted brands aren't asked for.
  await open(page, "artist", BIN);
  await expect(part(page, "Cars").getByRole("button", { name: "Restore K 9" })).toBeVisible();
  await expect(part(page, "Brands")).toHaveCount(0);
  // Sales: brands to change, cars to look at.
  await open(page, "sales", BIN);
  await expect(part(page, "Cars").getByRole("listitem")).toContainText("K 9");
  await expect(part(page, "Cars").getByRole("button")).toHaveCount(0);
  await expect(part(page, "Brands")).toBeVisible();
  await page.goto("/catalogue?brand=lumora");
  await expect(panel(page).getByRole("button", { name: "Delete Lumora" })).toBeVisible();
  await page.goto(`/catalogue?car=${VELA}`);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  // Read only: nothing to press.
  await open(page, "read_only", BIN);
  await expect(part(page, "Cars").getByRole("listitem")).toContainText("K 9");
  await expect(page.getByRole("button", { name: /^Restore/ })).toHaveCount(0);
});

test("a lost answer and a failed read say so", async ({ page }) => {
  await open(page, "ops", `/catalogue?car=${K9}`);
  await control("admin-mutate", { mode: "drop" });
  await panel(page).getByRole("button", { name: "Delete K 9" }).click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Delete it" }).click();
  await expect(question.getByRole("alert")).toContainText("couldn't confirm");
  await expect(question.getByRole("button", { name: "Delete it" })).toHaveCount(0);
  await control("recycle-bin", { mode: "down" });
  await page.goto(BIN);
  await expect(part(page, "Cars").getByRole("alert")).toContainText("couldn't be loaded");
  await expect(part(page, "Brands").getByRole("link", { name: "Try again" })).toBeVisible();
});

test("switched off, nothing of it is there or read", async ({ page }) => {
  await control("recycle-bin", { enabled: false });
  await open(page, "ops", BIN);
  await expect(page.getByRole("heading", { name: "K 9" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Recently deleted" })).toHaveCount(0);
  await page.goto(`/catalogue?car=${K9}`);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  expect(await asked("admin_recycle_bin")).toBe(0);
});

for (const colorScheme of ["light", "dark"] as const)
  test(`the view, the panel and the question, ${colorScheme}: fit, 44 px targets, axe finds nothing`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await open(page, "ops", `/catalogue?car=${K9}`);
    await deleteIt(page, "K 9");
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const [shot, address] of [
        ["view", BIN],
        ["question", "/catalogue?brand=lumora"],
      ] as const) {
        await page.goto(address);
        if (shot === "question") {
          await panel(page).getByRole("button").click();
          await expect(page.getByRole("alertdialog")).toBeVisible();
        } else await expect(part(page, "Brands")).toBeVisible();
        await proof(page, `recycle-bin-${shot}-${width}-${colorScheme}`);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [...document.querySelectorAll(":is(main, [role=alertdialog]) :is(a, button)")]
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
