// The Brochures page by what to do (admin_brochures_v2), in a real browser against the built admin and the
// contract fake: the four groups and the taken-down one, the same lines and counts as the table of before,
// the state and the brand in the address, what each role is offered, every state, and the layout with axe at
// 390, 768, 1440 and 2560 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL } from "../playwright.config";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const ADMIN = "https://configurator.example.test/admin/brochures#";
const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const card = (page: Page, name: string, car: string, market: string) =>
  group(page, name).getByRole("listitem").filter({ hasText: car }).filter({ hasText: market });
const filter = (page: Page, name: string) =>
  page.getByRole("group", { name: "Show" }).getByRole("button", { name: new RegExp(`^${name}`) });
const reads = async () =>
  (await requestLog()).filter((r) => r.path.endsWith("/rpc/admin_brochures")).length;

test.beforeEach(async () => {
  await control("reset");
  for (const on of ["cars", "analytics", "page-visits"]) await control(on, { enabled: true });
  await control("brochures", { enabled: true, v2: true });
});

test("every group, with its parts, its visits and the way on", async ({ page }) => {
  await control("brochures", { mode: "ready" });
  await signInFully(page, OWNER, "/brochures");
  const finish = group(page, "Finish these").getByRole("listitem");
  await expect(finish).toHaveCount(2);
  // The closest to ready first; ready by the database is only "to check", and it says who checks the rest.
  await expect(finish.first()).toContainText("Vela 3");
  await expect(finish.first()).toContainText("Ready to check");
  await expect(finish.first()).toContainText("The current admin checks the rest.");
  await expect(finish.first().getByRole("link", { name: /^Check it, Vela 3, QY/ })).toHaveAttribute(
    "href",
    `${ADMIN}/lumora/models/car-2`,
  );
  await expect(finish.first().getByRole("link", { name: /^See live/ })).toHaveCount(0);
  // Live from the earlier site, with a new version started.
  const k9 = card(page, "Finish these", "K 9", "QX");
  await expect(k9).toContainText("Text and figures are missing");
  await expect(k9).toContainText("2 sections without a headline · 1 figure to confirm");
  await expect(k9.getByRole("link", { name: /^Continue, K 9, QX/ })).toBeVisible();
  await expect(k9.getByRole("link", { name: /^See live, K 9, QX/ })).toHaveAttribute(
    "href",
    `${FAKE_URL}/brands/kestrane-qx/car-1`,
  );

  await expect(group(page, "Published").getByRole("listitem")).toHaveCount(4);
  const vela = card(page, "Published", "Vela 3", "QX");
  await expect(vela).toContainText("Changed since it was published");
  await expect(vela.getByRole("link", { name: /^210 visits/ })).toHaveAttribute(
    "href",
    /^\/analytics\?period=30d&car=.*&tab=visits$/,
  );
  await expect(vela.getByRole("button", { name: /^Copy link, Vela 3, QX/ })).toBeVisible();
  await expect(vela.getByRole("link", { name: /^Continue, Vela 3, QX/ })).toBeVisible();
  await expect(card(page, "Published", "K 9", "QX")).toContainText("New version in progress");
  await expect(card(page, "Published", "Lone 1", "QY")).toContainText("earlier brochure site");

  // Not in the design, and never lost: the one that was taken down.
  await expect(card(page, "Taken down", "K 9", "QY")).toBeVisible();
  await expect(group(page, "Start next").getByRole("listitem")).toHaveCount(2);
  await expect(
    card(page, "Start next", "Orin Hybrid", "No market yet").getByRole("link", { name: /^Start/ }),
  ).toHaveAttribute("href", `${ADMIN}/lumora/models/car-3`);

  // Every line of the table of before is under its brand.
  const chips = group(page, "By brand").locator("details li");
  await expect(chips).toHaveCount(8);
  await expect(group(page, "By brand").locator("details[open]")).toHaveCount(1);
});

test("the counts are the table's; the state, the brand and the search ask nobody and stay in the address", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/brochures");
  for (const [name, count] of [
    ["All", 8],
    ["To finish", 2],
    ["Published", 4],
    ["Not started", 2],
    ["Taken down", 1],
  ] as const)
    await expect(filter(page, name)).toHaveText(`${name}${count}`);
  const before = await reads();
  await filter(page, "Not started").click();
  await expect(page).toHaveURL(/\/brochures\?state=none$/);
  await expect(group(page, "Finish these")).toHaveCount(0);
  await expect(group(page, "By brand").locator("details li")).toHaveCount(2);
  await page.getByRole("combobox", { name: "Brand" }).selectOption("lumora");
  await expect(page).toHaveURL(/state=none&brand=lumora$/);
  await filter(page, "All").click();
  await expect(page).toHaveURL(/\/brochures\?brand=lumora$/);
  await page.getByRole("searchbox", { name: "Find a car" }).fill("vela");
  await expect(group(page, "Published").getByRole("listitem")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Find a car" }).fill("nobody");
  await expect(page.getByText("Nothing here for these filters.")).toBeVisible();
  expect(await reads()).toBe(before);

  // Today's links.
  await page.goto("/brochures?state=work");
  await expect(filter(page, "To finish")).toHaveAttribute("aria-pressed", "true");
  await expect(group(page, "Finish these").getByRole("listitem")).toHaveCount(2);
  await expect(group(page, "Published")).toHaveCount(0);
  await page.goto("/brochures?state=down&brand=kestrane");
  await expect(group(page, "Taken down").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("combobox", { name: "Brand" })).toHaveValue("kestrane");
});

test("who can't change a brochure sees the draft, and no way to change or start one", async ({
  page,
}) => {
  await signInFully(page, staffEmail("read_only"), "/brochures");
  await expect(group(page, "Finish these").getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /^(Continue|Check it|Start),/ })).toHaveCount(0);
  await expect(
    card(page, "Finish these", "K 9", "QX").getByRole("link", { name: /^See the draft, K 9/ }),
  ).toBeVisible();
  await page.context().clearCookies();
  // The artist can't open Analytics: no visits and no use, and the page says neither.
  await signInFully(page, staffEmail("artist"), "/brochures");
  await expect(group(page, "Published")).toContainText("Live for everyone");
  await expect(page.getByText(/\d visits?$/)).toHaveCount(0);
  await expect(page.getByText(/used its configurator/)).toHaveCount(0);
});

test("the market, loading, a failure, nothing yet, and the flag off: the table of before", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/brochures");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QX" }).click();
  await expect(filter(page, "All")).toHaveText("All3");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "All markets" }).click();
  await expect(filter(page, "All")).toHaveText("All8");
  await control("brochures", { mode: "down" });
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "couldn't be loaded" })).toBeVisible();
  await control("brochures", { mode: "missing" });
  await page.reload();
  await expect(page.getByText(/^Brochures can't be shown yet/)).toBeVisible();
  await control("brochures", { mode: "slow" });
  await page.goto("/brochures", { waitUntil: "commit" });
  await expect(page.getByText("Loading the brochures…")).toHaveCount(1);
  await expect(filter(page, "All")).toBeVisible();
  await control("brochures", { mode: "normal", v2: false });
  await page.reload();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(group(page, "Finish these")).toHaveCount(0);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
  [2560, 1440],
] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("everything fits, pictures keep their shape, targets are 44 px, axe finds nothing", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await control("brochures", { mode: "ready" });
        await signInFully(page, OWNER, "/brochures");
        await expect(group(page, "Finish these")).toBeVisible();
        await proof(page, `board-${width}-${colorScheme}`);
        const seen = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [...document.querySelectorAll("main :is(button, a, select, summary)")].flatMap(
            (el) => {
              const at = el.getBoundingClientRect();
              return at.width > 1 && (at.width < 44 || at.height < 44) ? [el.textContent] : [];
            },
          ),
          cut: [...document.querySelectorAll("[data-car-picture]")].filter((el) => {
            const at = el.getBoundingClientRect();
            return Math.abs(at.width / at.height - 16 / 9) > 0.05;
          }).length,
          moving: document.getAnimations().length,
        }));
        expect(seen).toEqual({ overflows: false, small: [], cut: 0, moving: 0 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
      });
    });
