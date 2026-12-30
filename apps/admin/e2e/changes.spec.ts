// The audit trail (A7b) in a real browser, against the built admin and the contract fake: the list, its
// filters and pages, who sees what, the kill path, 390, 768 and 1440 px, axe and reduced motion.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const trail = (page: Page) => page.getByRole("region", { name: "Audit trail" });
const rows = (page: Page) => trail(page).getByRole("listitem");
const WIDTHS = [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const;

test.beforeEach(async () => {
  await control("reset");
  await control("changes-flag", { enabled: true });
});

test("the owner reads the trail, filters it and pages through it", async ({ page }) => {
  await signInFully(page, OWNER, "/changes");
  await expectShell(page, "Fixture superadmin, Owner", "Changes");
  await expect(rows(page)).toHaveCount(50);
  await expect(rows(page).first()).toContainText("150 · ");
  await expect(rows(page).first()).toContainText(
    "Changed a model — Fixture One · M1 · Staff member",
  );
  const role = rows(page).filter({ hasText: "Changed a person's role" });
  await expect(role).toContainText("Fixture sales · Fixture superadmin");
  await expect(role).toContainText("Role: Operations → Sales");

  await page.getByRole("link", { name: "Older" }).click();
  await expect(rows(page).first()).toContainText("100 · ");
  await expect(page.getByRole("link", { name: "Older" })).toHaveCount(0);
  await page.getByRole("link", { name: "Newest" }).click();
  await expect(rows(page).first()).toContainText("150 · ");

  await page.getByLabel("Area", { exact: true }).selectOption({ label: "Staff" });
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/area=staff/);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("form")).toHaveCount(1);
  await expect(rows(page)).toContainText("Also changed: display name");
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(rows(page)).toHaveCount(50);
  await expect(page.getByLabel("Area", { exact: true })).toHaveValue("");
});

test("a change names its car, client or person, and opens the page of each", async ({ page }) => {
  await control("cars", { enabled: true, mode: "figures" });
  await control("clients", { enabled: true });
  await control("users-flag", { enabled: true });
  await signInFully(page, OWNER, "/changes");
  await expect(rows(page).filter({ hasText: "Viewer · Leads" })).toHaveCount(1);
  await expect(trail(page)).not.toContainText("fixture-one");
  const brand = rows(page).filter({ hasText: "Added a client's brand" });
  await expect(brand).toContainText("Fixture Motors · Fixture Two");
  await expect(brand).toContainText("Market: Egypt");
  await expect(brand.getByRole("link", { name: "Fixture Motors" })).toHaveAttribute(
    "href",
    /^\/clients\?client=/,
  );
  await expect(
    rows(page)
      .filter({ hasText: "link to the configurator" })
      .getByRole("link", { name: "Fixture One · M1" }),
  ).toHaveAttribute("href", /^\/catalogue\?car=/);
  await rows(page)
    .filter({ hasText: "Changed a person's role" })
    .getByRole("link", { name: "Fixture sales" })
    .click();
  await expect(page).toHaveURL(/\/staff#/);
  await expect(page.locator("[data-person]:focus")).toContainText("Fixture sales");
});

test("another role sees only its areas, and never the older rows with none", async ({ page }) => {
  await signInFully(page, staffEmail("artist"), "/changes");
  await expect(rows(page).first()).toBeVisible();
  await expect(trail(page)).not.toContainText("Fixture Old Hand");
  await expect(trail(page)).not.toContainText("person's role");
  await expect(trail(page)).not.toContainText("Fixture Two");
});

test("empty, missing, failed and a bad address each say so in one sentence", async ({ page }) => {
  await signInFully(page, OWNER, "/changes");
  for (const [sections, sentence] of [
    ["empty", "There are no changes you can see for these filters."],
    ["missing", "The audit trail isn't available yet."],
    ["down", "The audit trail couldn't be loaded."],
  ] as const) {
    await control("overview", { sections });
    await page.goto("/changes");
    await expect(trail(page).getByText(sentence)).toBeVisible();
  }
  await control("overview", { sections: "normal" });
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(rows(page)).toHaveCount(50);
  await page.goto("/changes?from=2026-02-30&to=2026-03-01&area=nope");
  await expect(page.getByText("Those dates can't be used")).toBeVisible();
  await expect(page.getByText("That area isn't one of the list")).toBeVisible();
});

test("the kill path: off, the one line, and the log is never read", async ({ page }) => {
  await control("changes-flag", { enabled: false });
  await signInFully(page, OWNER, "/changes");
  await expect(page.getByText("Changes arrives in A7b.")).toBeVisible();
  expect((await requestLog()).filter((r) => r.path.endsWith("admin_audit_log"))).toEqual([]);
});

for (const [width, height] of WIDTHS) {
  test(`${width} wide: no sideways scroll, 44 px targets, axe in both themes`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await control("cars", { enabled: true, mode: "figures" });
    await control("clients", { enabled: true });
    await control("users-flag", { enabled: true });
    await signInFully(page, OWNER, "/changes");
    await expect(rows(page)).toHaveCount(50);
    const problems = await page.evaluate(() => {
      const found: string[] = [];
      if (document.documentElement.scrollWidth > window.innerWidth) found.push("overflow");
      for (const el of document.querySelectorAll<HTMLElement>(
        "main a, main button, main input, main select",
      )) {
        const box = el.getBoundingClientRect();
        if (box.width < 44 || box.height < 44)
          found.push(`${el.textContent} ${box.width}x${box.height}`);
      }
      for (const el of document.querySelectorAll("main *")) {
        const s = getComputedStyle(el);
        if (
          s.transitionProperty !== "none" &&
          s.transitionDuration.split(",").some((d) => parseFloat(d) > 0)
        )
          found.push(`moves: ${el.tagName}`);
      }
      return found;
    });
    expect(problems).toEqual([]);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await proof(page, `changes-${width}-${colorScheme}`);
      const { violations, passes } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(passes.length).toBeGreaterThan(10);
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
    }
  });
}
