// The Brochures page (A26), view only, in a real browser against the built admin and the contract fake: the
// figures, every state, the two filters, the market, the links on, what each role is offered, the kill path,
// a database without the read, and the layout with axe at 390, 768 and 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_NO_GOOGLE_PORT, FAKE_URL } from "../playwright.config";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const VIEWER = staffEmail("read_only");
const ADMIN = "https://configurator.example.test/admin/brochures#";
const main = (page: Page) => page.getByRole("main");
const row = (page: Page, car: string, market: string) =>
  page
    .getByRole("row")
    .filter({ hasText: car })
    .filter({ hasText: `· ${market}` });
const figure = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "Summary", exact: true })
    .locator("dl")
    .filter({ has: page.getByRole("term").filter({ hasText: name }) });
const calls = async (path: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(path)).length;

test.beforeEach(async () => {
  await control("reset");
  for (const on of ["brochures", "cars", "analytics", "page-visits"])
    await control(on, { enabled: true });
});

test("the figures, every state, what is missing, the visits and the links on", async ({ page }) => {
  await signInFully(page, OWNER, "/brochures");
  await expectShell(page, "Fixture superadmin, Owner", "Brochures");
  await expect(figure(page, "Published")).toContainText("4");
  await expect(figure(page, "Published")).toContainText("1 has a new version in progress");
  await expect(figure(page, "In progress")).toContainText("2");
  await expect(figure(page, "In progress")).toContainText("Finish these first");
  await expect(figure(page, "Not started")).toContainText("2");
  await expect(page.getByRole("row")).toHaveCount(9);

  // Live from the site's own files, and a new version started: both are said.
  const k9 = row(page, "K 9", "QX");
  await expect(k9).toContainText("Published");
  await expect(k9).toContainText("From the earlier brochure site");
  await expect(k9).toContainText("New version in progress");
  await expect(k9).toContainText("New version: text, figures");
  await expect(k9).toContainText("2 sections without a headline · 1 figure to confirm");
  await expect(k9.getByRole("link", { name: /^Open the K 9, QX brochure/ })).toHaveAttribute(
    "href",
    `${FAKE_URL}/brands/kestrane-qx/car-1`,
  );
  await expect(k9.getByRole("link", { name: /^Continue, K 9, QX/ })).toHaveAttribute(
    "href",
    `${ADMIN}/kestrane/models/car-1`,
  );

  const vela = row(page, "Vela 3", "QX");
  await expect(vela).toContainText("Changed since it was published");
  await expect(vela.getByRole("link", { name: /^210 visits/ })).toHaveAttribute(
    "href",
    /^\/analytics\?period=30d&car=.*&tab=visits$/,
  );
  await expect(vela.getByRole("link", { name: "Vela 3", exact: true })).toHaveAttribute(
    "href",
    /^\/catalogue\?car=/,
  );
  await expect(vela.getByRole("link", { name: "Lumora", exact: true })).toHaveAttribute(
    "href",
    "/catalogue?brand=lumora",
  );
  // The other market's brochure is under the brand's main id, and isn't offered a second start.
  await expect(row(page, "Vela 3", "QY").getByRole("link", { name: /^Continue/ })).toHaveAttribute(
    "href",
    `${ADMIN}/lumora/models/car-2`,
  );
  await expect(row(page, "Orin Hybrid", "No market yet")).toContainText("Everything");
  await expect(
    row(page, "Orin Hybrid", "No market yet").getByRole("link", { name: /^Start/ }),
  ).toHaveAttribute("href", `${ADMIN}/lumora/models/car-3`);
  await expect(row(page, "Lone 1", "QY")).toContainText("From the earlier brochure site");

  // The filters and the search are in the browser.
  const before = await calls("/rpc/admin_brochures");
  await page.getByRole("combobox", { name: "State" }).selectOption("work");
  await expect(page.getByRole("row")).toHaveCount(3);
  await page.getByRole("combobox", { name: "Brand" }).selectOption("lumora");
  await expect(page.getByRole("row")).toHaveCount(2);
  await page.getByRole("combobox", { name: "State" }).selectOption("down");
  await expect(
    main(page).getByText("Nothing here for this market and these filters."),
  ).toBeVisible();
  expect(await calls("/rpc/admin_brochures")).toBe(before);
});

test("the market in the top bar filters the list and the counts", async ({ page }) => {
  await signInFully(page, OWNER, "/brochures");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByRole("row")).toHaveCount(4);
  await expect(figure(page, "Published")).toContainText("1");
  await expect(figure(page, "In progress")).toContainText("1");
  await expect(figure(page, "Not started")).toContainText("Every car has one");
  await expect(row(page, "K 9", "QY")).toContainText("Taken down");
});

test("the address opens a filter, and a brand's Catalogue page leads here", async ({ page }) => {
  await signInFully(page, OWNER);
  await page.goto("/brochures?state=none");
  await expect(page.getByRole("combobox", { name: "State" })).toHaveValue("none");
  await expect(page.getByRole("row")).toHaveCount(3);
  await page.goto("/catalogue?brand=kestrane");
  await main(page)
    .getByRole("link", { name: /^Brochures/ })
    .click();
  await expect(page).toHaveURL(/\/brochures\?brand=kestrane$/);
  await expect(page.getByRole("row")).toHaveCount(3);
});

test("a person who may only look gets the draft, and no start", async ({ page }) => {
  await signInFully(page, VIEWER, "/brochures");
  await expect(
    row(page, "Vela 3", "QY").getByRole("link", { name: /^See the draft/ }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /^(Start|Continue)/ })).toHaveCount(0);
});

test("a role without the area is refused, and nothing is read", async ({ page }) => {
  await signInFully(page, staffEmail("hr"));
  await page.goto("/brochures");
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(await calls("/rpc/admin_brochures")).toBe(0);
});

test("the kill path: the flag off, one line, and no brochure is read", async ({ page }) => {
  await control("brochures", { enabled: false });
  await signInFully(page, OWNER, "/brochures");
  await expect(main(page).getByText("Brochures arrives in A26.")).toBeVisible();
  expect(await calls("/rpc/admin_brochures")).toBe(0);
});

test("without the page-visits flag there is no visits column", async ({ page }) => {
  await control("page-visits", { enabled: false });
  await signInFully(page, OWNER, "/brochures");
  await expect(row(page, "Vela 3", "QX")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Visits, 30 days" })).toHaveCount(0);
});

test("loading, a database without the read, a failure and no cars", async ({ page }) => {
  await control("brochures", { mode: "missing" });
  await signInFully(page, OWNER, "/brochures");
  await expect(main(page).getByText(/waiting for an update/)).toBeVisible();
  await control("brochures", { mode: "down" });
  await page.reload();
  await expect(main(page).getByRole("alert")).toContainText("The brochures couldn't be loaded.");
  await proof(page, "brochures-failed");
  await control("brochures", { mode: "slow" });
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(main(page).getByText("Loading the brochures…")).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(9);
  await control("brochures", { mode: "empty" });
  await page.reload();
  // The site's own pages are live whatever the database holds.
  await expect(page.getByRole("row")).toHaveCount(3);
});

test.describe("without the two settings", () => {
  test.use({ baseURL: `http://localhost:${ADMIN_NO_GOOGLE_PORT}` });
  test("it says what isn't connected, and has no dead links", async ({ page }) => {
    await signInFully(page, OWNER, "/brochures");
    await expect(main(page).getByText(/^The brochure site isn't connected yet/)).toBeVisible();
    await expect(main(page).getByText("Visits aren't connected yet.")).toBeVisible();
    await expect(main(page).getByRole("link", { name: /^(Open|Continue|Start)/ })).toHaveCount(0);
    await control("brochures", { mode: "empty" });
    await page.reload();
    await expect(main(page).getByText(/^No cars yet/)).toBeVisible();
  });
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("everything fits, targets are 44 px, axe finds nothing, nothing moves", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OWNER, "/brochures");
        await expect(figure(page, "Published")).toBeVisible();
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [...document.querySelectorAll("main button, main a, main select")].flatMap(
            (el) => {
              const box = el.getBoundingClientRect();
              return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            },
          ),
          moving: document.getAnimations().length,
        }));
        expect(layout).toEqual({ overflows: false, small: [], moving: 0 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
        await proof(page, `brochures-${width}-${colorScheme}`);
      });
    });
  }
}
