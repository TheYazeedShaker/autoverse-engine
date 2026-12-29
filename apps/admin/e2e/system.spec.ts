// The System page (A7b), view only, in a real browser against the built admin and the contract fake: what is
// wrong now, what each role is told, the ways into the current admin, the kill path, every state, and the
// layout with axe at 390, 768 and 1440 px in both themes. Made-up cars, people and companies only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const VELA = "/catalogue?car=ca400000-0000-4000-8000-000000000002";
const SERVER = "https://configurator.example.test";
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const row = (page: Page, table: string, name: string) =>
  region(page, table).getByRole("row").filter({ hasText: name });
const figure = (page: Page, name: string) =>
  region(page, "Summary").locator("dl").filter({ hasText: name });
const CHECKS = "Configurator checks, last 14 days";
const SIGN_INS = "N-Gen sign-ins, last 7 days";
const own = async () =>
  (await requestLog()).filter((r) =>
    /open_problems|uptime_daily|alert_settings|ngen_sign_ins/.test(r.path),
  ).length;

test.beforeEach(async () => {
  await control("reset");
  await control("system", { enabled: true });
  await control("cars", { enabled: true });
  await control("clients", { enabled: true });
  await control("analytics", { late: "normal" });
});

test("the owner: what is wrong first, then the checks, the alerts, and N-Gen", async ({ page }) => {
  await signInFully(page, OWNER, "/system");
  await expectShell(page, "Fixture superadmin, Owner", "System");
  const now = region(page, "Wrong now").getByRole("listitem");
  await expect(now).toHaveText([
    /^Lumora Vela 3, QY isn't working since /,
    /^The configurator server is failing or slow since /,
    /^Kestrane K 9, QX has gone quiet since /,
    /^2sign-ins to N-Gen to check/,
    /^Alert emails are paused Until /,
  ]);
  await expect(now.first().getByRole("link")).toHaveAttribute("href", VELA);
  await expect(figure(page, "Not working now")).toContainText("1of 4 configurators");
  await expect(figure(page, "Unread alerts")).toContainText("2");
  await expect(figure(page, "Alert emails")).toContainText("Paused");

  // The worst first; a car nobody checks is there too.
  const rows = region(page, CHECKS).getByRole("row");
  await expect(rows.nth(1)).toContainText("Not working");
  await expect(rows.nth(1)).toContainText("A failed check on 2 of 5 days");
  await expect(row(page, CHECKS, "Orin Hybrid")).toContainText("Not checked");
  await expect(row(page, CHECKS, "K 9")).toContainText("100%");
  await expect(row(page, CHECKS, "K 9").getByRole("link")).toHaveAttribute("href", /^\/catalogue/);
  await expect(region(page, "Slow pages, last 7 days")).toContainText("Slowest 1 in 20");
  await expect(row(page, "Latest alerts", "AWS spend")).toContainText("USD 812.40");

  await expect(row(page, "Who gets alert emails", "on-call@")).toContainText(
    "A configurator stops working, A configurator works again",
  );
  await expect(row(page, "Who gets alert emails", "gone@")).toContainText("Asked to stop");
  await expect(
    region(page, "What sends an email")
      .getByRole("listitem")
      .filter({ hasText: "Unusual activity" }),
  ).toContainText("Off");
  await expect(row(page, SIGN_INS, "driver@").first()).toContainText("Paris, France");
  await expect(
    row(page, SIGN_INS, "driver@").first().getByRole("link", { name: "Fixture Motors" }),
  ).toHaveAttribute("href", /^\/clients\?client=/);
  await expect(row(page, "Where each client signs in from", "Second Client")).toContainText(
    "Anywhere",
  );
});

test("a change is made in the current admin, and each link says so", async ({ page }) => {
  await signInFully(page, OWNER, "/system");
  const to = (name: RegExp) => main(page).getByRole("link", { name });
  for (const [name, path] of [
    [/^Change alert emails\. Opens the current admin/, "/admin/settings"],
    [/^Answer in the current admin\. Opens the current admin/, "/admin/studio-access"],
    [/^Try a protected car on this phone\. Opens the current admin/, "/admin/frames-test"],
  ] as const) {
    await expect(to(name)).toHaveAttribute("href", `${SERVER}${path}`);
    await expect(to(name)).toHaveAttribute("target", "_blank");
  }
  // Nothing here changes anything: what can be pressed only finds or turns pages.
  await expect(
    main(page).getByRole("button", { name: /save|pause|send|add|remove|sign out|fine/i }),
  ).toHaveCount(0);
});

test("tech and operations: everything that is wrong, and no address, city or amount", async ({
  page,
}) => {
  for (const [role, client] of [
    ["tech", false],
    ["ops", true],
  ] as const) {
    await page.context().clearCookies();
    await signInFully(page, staffEmail(role), "/system");
    await expect(region(page, "Wrong now").getByRole("listitem")).toHaveCount(5);
    await expect(region(page, "Who gets alert emails")).toContainText("3 addresses on the list");
    await expect(region(page, SIGN_INS)).toContainText("Somebody with an account");
    await expect(main(page)).toContainText("Your role can't see addresses or cities.");
    await expect(main(page)).not.toContainText(/@|Paris|Dubai|USD/);
    await expect(main(page).getByText("Fixture Motors").first()).toBeVisible({ visible: client });
    // Nothing hidden is sent to the browser either.
    expect(await page.content()).not.toMatch(/client-one\.example|on-call@|Paris/);
  }
});

test("a role without the area is refused", async ({ page }) => {
  await signInFully(page, staffEmail("sales"));
  await page.goto("/system");
  await expect(page).toHaveURL(/\/no-access$/);
  expect(await own()).toBe(0);
});

test("switched off, the page is the shell and nothing is read", async ({ page }) => {
  await control("system", { enabled: false });
  await signInFully(page, OWNER, "/system");
  await expect(main(page).getByText("System arrives in A7b.")).toBeVisible();
  expect(await own()).toBe(0);
});

test("failed, not there yet, nothing to say and loading each say so", async ({ page }) => {
  await control("system", { mode: "down" });
  await signInFully(page, OWNER, "/system");
  for (const line of [
    "Open problems couldn't be loaded.",
    "The checks couldn't be loaded.",
    "Who gets alert emails couldn't be loaded.",
    "N-Gen's sign-ins couldn't be loaded.",
  ])
    await expect(main(page).getByRole("alert").filter({ hasText: line })).toBeVisible();
  // What could be read is still there.
  await expect(region(page, "Wrong now")).toContainText("Lumora Vela 3, QY isn't working");
  await expect(region(page, "Latest alerts")).toBeVisible();
  await proof(page, "system-down");
  await control("system", { mode: "normal" });
  await main(page).getByRole("link", { name: "Try again" }).first().click();
  await expect(region(page, CHECKS)).toBeVisible();

  await control("system", { mode: "missing" });
  await page.goto("/system");
  await expect(
    main(page).getByText(/^Checks by day can't be shown yet: the database is waiting/),
  ).toBeVisible();

  await control("system", { mode: "empty" });
  await control("cars", { enabled: false });
  await page.goto("/system");
  // N-Gen's sign-ins aren't there, so the page doesn't say that all is well.
  await expect(region(page, "Wrong now")).toContainText("not everything could be checked");
  await expect(region(page, CHECKS)).toContainText("Not checked");
  await expect(region(page, "Who gets alert emails")).toContainText("Nobody is on the list.");
  await expect(main(page).getByText("N-Gen's sign-ins aren't in this database.")).toBeVisible();

  await control("system", { mode: "slow" });
  await page.goto("/system", { waitUntil: "commit" });
  await expect(main(page).getByRole("status").first()).toHaveText("Checking what is working…");
  await expect(region(page, "Wrong now")).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("the page fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        for (const role of ["superadmin", "tech"]) {
          await page.context().clearCookies();
          await signInFully(page, staffEmail(role), "/system");
          await expect(region(page, SIGN_INS)).toBeVisible();
          await proof(page, `system-${role}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [...document.querySelectorAll("main button, main a, main select, main summary")]
              .filter((el) => {
                const box = el.getBoundingClientRect();
                return box.width > 0 && box.height > 0 && (box.width < 44 || box.height < 44);
              })
              .map((el) => el.textContent),
          }));
          expect.soft(layout, role).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              violations.map(
                (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
              ),
              role,
            )
            .toEqual([]);
        }
      });
    });
  }
}
