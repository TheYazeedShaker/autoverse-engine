// Each role's notifications in the bell (admin_role_notifications) in a real browser, against the built admin and
// the contract fake with admin-mutate's own handler: who is told of what, opening one, marking as read for one
// person, a mark that isn't saved, the kill path, every state, and the panel with axe at 390, 768 and 1440 px in
// both themes. Made-up cars and companies only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const bell = (page: Page) => page.getByRole("button", { name: /^(Notifications|Alerts)/ });
const panel = (page: Page) => page.getByRole("dialog", { name: "Notifications" });
const mine = (page: Page) =>
  panel(page).getByRole("region", { name: "For you" }).getByRole("listitem");
const reads = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;
const as = async (page: Page, role: string) => {
  await page.context().clearCookies();
  await signInFully(page, staffEmail(role));
  await page.goto("/");
};

test.beforeEach(async () => {
  await control("reset");
  for (const on of ["top-bar", "notifications", "clients", "finance", "system"])
    await control(on, { enabled: true });
  await control("leads-flag", { enabled: true });
  await control("cars", { enabled: true });
});

test("each role is told of its own, and a role with nothing has no bell", async ({ page }) => {
  test.slow();
  for (const [role, count, titles] of [
    [
      "sales",
      "2",
      ["New lead: Lumora Vela 3", "Waiting more than a day for a call: Lumora Vela 3"],
    ],
    ["finance", "1", ["Invoice NM-2026-0004 is late"]],
    [
      "marketing",
      "2",
      [
        "Lumora Vela 3's brochure looks complete: check it",
        "Lumora K 9's brochure changed since it went live: check it",
      ],
    ],
  ] as const) {
    await as(page, role);
    await expect(bell(page)).toHaveAccessibleName(`Notifications, ${count} not read`);
    await bell(page).click();
    await expect(mine(page)).toHaveCount(titles.length);
    for (const [i, title] of titles.entries()) await expect(mine(page).nth(i)).toContainText(title);
    // The system's alerts are only for who reads System.
    await expect(panel(page).getByRole("region", { name: "System alerts" })).toHaveCount(0);
  }
  expect(await reads("admin_ops_alerts")).toBe(0);
  const asked = await reads("admin_notifications");
  await as(page, "artist");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(bell(page)).toHaveCount(0);
  expect(await reads("admin_notifications")).toBe(asked);
});

test("operations: tokens, what is left and until when, with the system's alerts under them", async ({
  page,
}) => {
  await as(page, "ops");
  await bell(page).click();
  await expect(mine(page).nth(0)).toContainText(/running low on tokens.*180 left until /);
  await expect(mine(page).nth(1)).toContainText("A trial's tokens don't renew");
  await expect(
    panel(page).getByRole("region", { name: "System alerts" }).getByRole("listitem").first(),
  ).toContainText("stopped working");
  await expect(panel(page).getByRole("link", { name: "All alerts" })).toBeVisible();
});

test("opening one marks it, the button marks the rest, for this person alone", async ({ page }) => {
  await as(page, "sales");
  await bell(page).click();
  await mine(page).first().getByRole("link").click();
  await expect(page).toHaveURL(/\/leads\?lead=00000000-0000-4000-8000-0000000a0001$/);
  await expect(panel(page)).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName("Notifications, 1 not read");
  await bell(page).click();
  await panel(page).getByRole("button", { name: "Mark all as read" }).click();
  await expect(bell(page)).toHaveAccessibleName("Notifications");
  await expect(panel(page).getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
  await expect.poll(() => reads("admin_mark_notifications_read")).toBe(2);
  // Kept by the database, not only by this tab.
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName("Notifications");
  await as(page, "superadmin");
  await bell(page).click();
  await expect(mine(page).filter({ hasText: "New lead" })).toContainText("not read");
});

test("a mark that isn't saved comes back, and says so", async ({ page }) => {
  await as(page, "finance");
  await control("admin-mutate", { mode: "missing" });
  await bell(page).click();
  await panel(page).getByRole("button", { name: "Mark all as read" }).click();
  await expect(panel(page).getByRole("alert")).toHaveText("Marking as read isn't switched on yet.");
  await expect(bell(page)).toHaveAccessibleName("Notifications, 1 not read");
});

test("switched off, the bell is the system's alerts and nothing else is read", async ({ page }) => {
  await control("notifications", { enabled: false });
  await as(page, "ops");
  await expect(bell(page)).toHaveAccessibleName(/^Alerts, \d+ not read$/);
  await as(page, "sales");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(bell(page)).toHaveCount(0);
  expect(await reads("admin_notifications")).toBe(0);
});

test("none, failed, and not in the database yet", async ({ page }) => {
  await control("notifications", { mode: "empty" });
  await as(page, "finance");
  await expect(bell(page)).toHaveAccessibleName("Notifications");
  await bell(page).click();
  await expect(panel(page)).toContainText("Nothing new for you.");
  await control("notifications", { mode: "down" });
  await page.reload();
  await bell(page).click();
  await expect(panel(page)).toContainText("Your notifications couldn't be loaded.");
  await control("notifications", { mode: "missing" });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(bell(page)).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the panel, ${colorScheme}: fits, 44 px targets, axe finds nothing`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await as(page, "superadmin");
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await bell(page).click();
      await expect(mine(page)).toHaveCount(6);
      await proof(page, `notifications-${width}-${colorScheme}`);
      const layout = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth,
        small: [...document.querySelectorAll("header button, [role=dialog] :is(a, button)")]
          .map((el) => [el.textContent, el.getBoundingClientRect()] as const)
          .filter(([, b]) => b.width > 1 && (b.width < 44 || b.height < 44))
          .map(([text]) => text),
      }));
      expect(layout, String(width)).toEqual({ overflows: false, small: [] });
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(violations.map((v) => `${width} ${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    }
  });
}
