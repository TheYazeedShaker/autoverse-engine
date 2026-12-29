// Bringing today's cars in (A11), in a real browser against the built admin, the contract fake and the
// real admin-mutate handler: a check, its report, the approval, every other answer, who may, both flags,
// and the layout with axe at 390, 768 and 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const IMPORT = "/catalogue?view=import";
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const calls = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true, import: true });
});

/** Asks for a check, and has the job worker answer it. */
async function checked(page: Page, answer: string) {
  await button(page, "Check today's cars").or(button(page, "Check again")).click();
  await expect(main(page).getByText(/Reading today's cars/)).toBeVisible();
  await control("cars", { answer });
  await page.getByRole("link", { name: "Refresh" }).click();
}

test("an owner checks, reads the report, and imports exactly that", async ({ page }) => {
  await signInFully(page, OWNER, "/catalogue");
  await page.getByRole("link", { name: "Bring today's cars in" }).click();
  await expect(main(page).getByText("Nothing has been checked yet.")).toBeVisible();
  await button(page, "Check today's cars").click();
  await expect(main(page).getByText(/Reading today's cars/)).toBeVisible();
  // Nothing is read again until somebody asks.
  const before = await calls("admin_catalogue_import");
  await page.waitForTimeout(1500);
  expect(await calls("admin_catalogue_import")).toBe(before);

  await control("cars", { answer: "ready" });
  await page.getByRole("link", { name: "Refresh" }).click();
  await expect(page.getByRole("row", { name: /^Cars 39 37 0 2 0$/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Needs an answer from you" })).toContainText(
    "no Arabic name",
  );
  await expect(page.getByRole("region", { name: "Differences" })).toContainText("Vela_3");

  await button(page, "Import exactly this").click();
  const question = page.getByRole("alertdialog", { name: "Import these cars?" });
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  expect(await calls("admin_catalogue_import_approve")).toBe(0);
  await button(page, "Import exactly this").click();
  await question.getByRole("button", { name: "Import", exact: true }).click();
  await expect(
    main(page).getByText(/^Imported on 30 Dec 2026.* by Fixture superadmin/),
  ).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(button(page, "Import exactly this")).toHaveCount(0);
  expect(await calls("admin_catalogue_import_approve")).toBe(1);
});

test("cars that changed since the check: nothing is imported, and the dialog says so", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await page.goto(IMPORT);
  await checked(page, "stale");
  await button(page, "Import exactly this").click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: "Import", exact: true }).click();
  await expect(question.getByRole("alert")).toHaveText(
    "The cars changed after this check: check again.",
  );
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(button(page, "Check again")).toBeVisible();
});

test("nothing to import, each failure, a lost answer and a missing function say so", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await page.goto(IMPORT);
  await checked(page, "empty");
  await expect(main(page).getByText(/^Nothing to import/)).toBeVisible();
  for (const [reason, words] of [
    ["not_connected", /data repository isn't set up/],
    ["source_refused", /its key, name or branch is refused/],
    ["source_invalid", /the data files or the answers file can't be read/],
    ["job_ended", /stopped before it had an answer/],
    ["something_new", /^The check failed\.$/],
  ] as const) {
    await checked(page, reason);
    await expect(main(page).getByText(words)).toBeVisible();
    await expect(button(page, "Import exactly this")).toHaveCount(0);
  }
  await control("admin-mutate", { mode: "drop" });
  await button(page, "Check again").click();
  await expect(main(page).getByText(/No answer came back/)).toBeVisible();
});

test("only an owner gets there: no link, no page and no call for anyone else", async ({ page }) => {
  await signInFully(page, staffEmail("ops"), "/catalogue");
  await expect(page.getByRole("row").filter({ hasText: "Vela 3" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Bring today's cars in" })).toHaveCount(0);
  await page.goto(IMPORT);
  await expect(page.getByRole("row").filter({ hasText: "Vela 3" })).toBeVisible();
  expect(await calls("admin_catalogue_import")).toBe(0);
});

test("switched off, an owner sees the list, and an open page's button is refused", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await page.goto(IMPORT);
  await expect(button(page, "Check today's cars")).toBeEnabled();
  await control("cars", { import: false });
  await button(page, "Check today's cars").click();
  await expect(main(page).getByText("This page is switched off.")).toBeVisible();
  expect(await calls("admin_catalogue_import_check")).toBe(0);
  await page.goto("/catalogue");
  await expect(page.getByRole("row").filter({ hasText: "Vela 3" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Bring today's cars in" })).toHaveCount(0);
});

test("before the first import, the empty list leads an owner here", async ({ page }) => {
  await control("cars", { mode: "empty" });
  await signInFully(page, OWNER, "/catalogue");
  await expect(main(page).getByText("Today's cars haven't been brought in yet.")).toBeVisible();
  await page.getByRole("link", { name: "Bring today's cars in" }).click();
  await expect(button(page, "Check today's cars")).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("the report and the question fit, targets are 44 px, axe finds nothing", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OWNER);
        await page.goto(IMPORT);
        await checked(page, "ready");
        await expect(button(page, "Import exactly this")).toBeEnabled();
        for (const part of ["report", "question"]) {
          if (part === "question") await button(page, "Import exactly this").click();
          await proof(page, `import-${part}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [
              ...document.querySelectorAll("main button, main a, [role=alertdialog] button"),
            ].flatMap((el) => {
              const box = el.getBoundingClientRect();
              const shown = box.width > 0 && box.height > 0;
              return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            }),
          }));
          expect.soft(layout, part).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              violations.map((v) => `${v.id}: ${v.nodes.length}`),
              part,
            )
            .toEqual([]);
        }
      });
    });
  }
}
