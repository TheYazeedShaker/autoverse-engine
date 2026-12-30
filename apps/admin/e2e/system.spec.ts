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

const ALERTS = "/system?tab=alerts";
const N_GEN = "/system?tab=n-gen";

test("what is wrong comes first, and each line opens its tab at the right place", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/system");
  await expectShell(page, "Fixture superadmin, Owner", "System");
  const lines = region(page, "Wrong now").getByRole("listitem");
  await expect(lines).toHaveText([
    /^Lumora Vela 3, QY isn't working since /,
    /^The configurator server is failing or slow since /,
    /^Kestrane K 9, QX has gone quiet since /,
    /^2sign-ins to N-Gen to check/,
    /^Alert emails are paused Until /,
  ]);
  await expect(figure(page, "Not working now")).toContainText("1of 4 configurators");
  await expect(figure(page, "Unread alerts")).toContainText("2");
  await expect(figure(page, "Alert emails")).toContainText("Paused");

  const tabs = page.getByRole("navigation", { name: "Parts of System" });
  for (const [line, tab, seen] of [
    [3, "N-Gen access", "N-Gen: sign-ins to check"],
    [4, "Alerts", "Who gets alert emails"],
    [1, "Configurators", "Slow pages, last 7 days"],
    [0, "Configurators", CHECKS],
  ] as const) {
    await lines.nth(line).getByRole("link").click();
    await expect(tabs.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    await expect(region(page, seen)).toBeInViewport();
    // Still on top of every tab.
    await expect(lines).toHaveCount(5);
  }
});

test("configurators: the worst first, with their days, and the server's speed", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/system");
  const rows = region(page, CHECKS).getByRole("row");
  await expect(rows.nth(1)).toContainText("Not working");
  await expect(rows.nth(1)).toContainText("A failed check on 2 of 5 days");
  await expect(rows.nth(1).getByRole("link")).toHaveAttribute("href", VELA);
  await expect(rows.nth(2)).toContainText("99.9%");
  await expect(row(page, CHECKS, "K 9")).toContainText("100%");
  await expect(rows.nth(4)).toContainText("Not checked");
  await expect(region(page, "Slow pages, last 7 days")).toContainText("Slowest 1 in 20");
});

test("39 configurators: ten a page, five on a phone, those with failed checks first", async ({
  page,
}) => {
  await control("system", { mode: "many" });
  await control("cars", { enabled: false });
  await signInFully(page, OWNER, "/system");
  const table = region(page, CHECKS);
  await expect(table).toContainText("Showing 1–10 of");
  await expect(table.getByRole("row").nth(1)).toContainText("Unit 31");
  await expect(table.getByRole("row").nth(2)).toContainText("Unit 21");
  const [width, height] = [390, 844];
  await page.setViewportSize({ width, height });
  await expect(table).toContainText("Showing 1–5 of");
  await expect(table.getByRole("listitem").first()).toContainText("Unit 31");
  await expect(table.getByRole("listitem")).toHaveCount(5);
  await proof(page, "system-many-390");
});

test("alerts: the newest, who gets them, and what sends one", async ({ page }) => {
  await signInFully(page, OWNER);
  await page.goto(ALERTS);
  await expect(row(page, "Latest alerts", "AWS spend")).toContainText("USD 812.40");
  const people = "Who gets alert emails";
  await expect(row(page, people, "on-call@")).toContainText(
    "A configurator stops working, A configurator works again",
  );
  await expect(row(page, people, "gone@")).toContainText("Asked to stop");
  await expect(
    region(page, "What sends an email")
      .getByRole("listitem")
      .filter({ hasText: "Unusual activity" }),
  ).toContainText("Off");
});

test("N-Gen access: what to check, who signed in, and the expected countries", async ({ page }) => {
  await signInFully(page, OWNER);
  await page.goto(N_GEN);
  await expect(region(page, "N-Gen: sign-ins to check").getByRole("listitem")).toHaveCount(2);
  const first = row(page, SIGN_INS, "driver@").first();
  await expect(first).toContainText("Paris, France");
  await expect(first.getByRole("link", { name: "Fixture Motors" })).toHaveAttribute(
    "href",
    /^\/clients\?client=/,
  );
  await expect(row(page, "Where each client signs in from", "Second Client")).toContainText(
    "Anywhere",
  );
});

test("a change is made in the current admin, and each link says so", async ({ page }) => {
  await signInFully(page, OWNER);
  for (const [address, name, path] of [
    [ALERTS, /^Change alert emails\. Opens the current admin/, "/admin/settings"],
    [N_GEN, /^Answer in the current admin\. Opens the current admin/, "/admin/studio-access"],
    // Under every tab.
    [ALERTS, /^Try a protected car on this phone\. Opens the current/, "/admin/frames-test"],
    ["/system", /^Alert emails and settings\. Opens the current admin/, "/admin/settings"],
  ] as const) {
    await page.goto(address);
    const link = main(page).getByRole("link", { name });
    await expect(link).toHaveAttribute("href", `${SERVER}${path}`);
    await expect(link).toHaveAttribute("target", "_blank");
    // Nothing here changes anything: what can be pressed only finds or turns pages.
    await expect(
      main(page).getByRole("button", { name: /save|pause|send|add|remove|sign out|fine/i }),
    ).toHaveCount(0);
  }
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
    for (const [address, words] of [
      [ALERTS, "3 addresses on the list"],
      [N_GEN, "Your role can't see addresses or cities."],
    ] as const) {
      await page.goto(address);
      await expect(main(page)).toContainText(words);
      await expect(main(page)).not.toContainText(/@|Paris|Dubai|USD/);
      // Nothing hidden is sent to the browser either.
      expect(await page.content()).not.toMatch(/client-one\.example|on-call@|Paris/);
    }
    await expect(region(page, SIGN_INS)).toContainText("Somebody with an account");
    await expect(main(page).getByText("Fixture Motors")).toHaveCount(client ? 7 : 0);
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
  const alert = (words: string) => main(page).getByRole("alert").filter({ hasText: words });
  // What could be read is still there.
  await expect(region(page, "Wrong now")).toContainText("Lumora Vela 3, QY isn't working");
  for (const [address, line] of [
    ["/system", "The checks couldn't be loaded."],
    [ALERTS, "Who gets alert emails couldn't be loaded."],
    [N_GEN, "N-Gen's sign-ins couldn't be loaded."],
  ] as const) {
    await page.goto(address);
    await expect(alert("Open problems couldn't be loaded.")).toBeVisible();
    await expect(alert(line)).toBeVisible();
  }
  await control("system", { mode: "normal" });
  await main(page).getByRole("link", { name: "Try again" }).first().click();
  await expect(region(page, SIGN_INS)).toBeVisible();
  await expect(page).toHaveURL(/tab=n-gen$/);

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
  await page.goto(ALERTS);
  await expect(region(page, "Who gets alert emails")).toContainText("Nobody is on the list.");
  await page.goto(N_GEN);
  await expect(main(page).getByText("N-Gen's sign-ins aren't in this database.")).toBeVisible();

  await control("system", { mode: "slow" });
  await page.goto("/system", { waitUntil: "commit" });
  await expect(main(page).getByRole("status").first()).toHaveText("Checking what is working…");
  await expect(region(page, "Wrong now")).toBeVisible();
});

test.describe("with its forms", () => {
  test.beforeEach(() => control("system", { edit: true }));
  const dialog = (page: Page) => page.getByRole("dialog");
  const question = (page: Page) => page.getByRole("alertdialog");

  test("the owner adds, changes and removes an address", async ({ page }) => {
    await signInFully(page, OWNER);
    await page.goto(ALERTS);
    await expect(main(page)).not.toContainText("View only");
    const people = "Who gets alert emails";
    await page.getByRole("button", { name: "Add an address" }).click();
    const box = dialog(page);
    await box.getByRole("textbox", { name: "Email address" }).fill("ops@studio.example.test");
    await box.getByRole("button", { name: "Add an address" }).click();
    await expect(box.getByText("This address is on the list already.")).toBeVisible();
    await box.getByRole("textbox", { name: "Email address" }).fill("New@studio.example.test");
    await box.getByRole("combobox", { name: "About" }).selectOption("Only what I choose");
    await box.getByRole("button", { name: "Add an address" }).click();
    await expect(box.getByText("Choose at least one.")).toBeVisible();
    await box.getByRole("checkbox", { name: "A client has no tokens left" }).check();
    await box.getByRole("button", { name: "Add an address" }).click();
    await expect(box).toHaveCount(0);
    await expect(row(page, people, "new@studio")).toContainText("A client has no tokens left");

    await page.getByRole("button", { name: "Change gone@studio.example.test" }).click();
    await box.getByRole("checkbox", { name: "Send alert emails to it" }).check();
    await expect(box).toContainText("This person asked to stop.");
    await box.getByRole("button", { name: "Save" }).click();
    await expect(row(page, people, "gone@")).toContainText("Everything");

    await page.getByRole("button", { name: "Change new@studio.example.test" }).click();
    await box.getByRole("button", { name: "Remove from the list" }).click();
    await expect(question(page)).toContainText("switch it off instead");
    await question(page).getByRole("button", { name: "Remove from the list" }).click();
    await expect(row(page, people, "new@studio")).toHaveCount(0);
    await expect(page.getByText("Removed.")).toBeVisible();
  });

  test("a kind is turned off, and the pause is changed but never over somebody else's", async ({
    page,
  }) => {
    await signInFully(page, staffEmail("tech"));
    await page.goto(ALERTS);
    // Addresses are the owner's.
    await expect(page.getByRole("button", { name: /address/i })).toHaveCount(0);
    const late = page.getByRole("button", { name: "Turn off: An invoice is late" });
    await late.click();
    await expect(page.getByRole("button", { name: "Turn on: An invoice is late" })).toBeVisible();

    await page.getByRole("button", { name: "Change the pause" }).click();
    await dialog(page).getByLabel("Last day of the pause").fill("2020-01-01");
    await dialog(page).getByRole("button", { name: "Pause", exact: true }).click();
    await expect(dialog(page)).toContainText("Choose today or a later day");
    await dialog(page).getByLabel("Last day of the pause").fill("");
    await dialog(page).getByRole("button", { name: "Pause", exact: true }).click();
    await expect(main(page)).toContainText("paused until somebody turns them on");

    await page.getByRole("button", { name: "Turn alert emails on" }).click();
    await question(page).getByRole("button", { name: "Turn alert emails on" }).click();
    await expect(main(page).getByText("Alert emails are on.").first()).toBeVisible();
    await page.getByRole("button", { name: "Pause all alert emails" }).click();
    await control("system", { touch: true });
    await dialog(page).getByRole("button", { name: "Pause", exact: true }).click();
    // Somebody paused them the same way meanwhile: said, and nothing is written over.
    await expect(dialog(page).getByRole("alert")).toContainText(/somebody else changed this/i);
  });

  test("the owner answers unusual activity; operations only see it", async ({ page }) => {
    await signInFully(page, OWNER, "/system");
    const table = region(page, "Unusual activity");
    await expect(table.getByRole("row")).toHaveCount(4);
    await page.getByRole("button", { name: "Solved: Kestrane K 9, QX has gone quiet" }).click();
    await expect(question(page)).toContainText("This can't be taken back.");
    await question(page).getByRole("button", { name: "Solved" }).click();
    await expect(table.getByRole("row")).toHaveCount(3);
    await page.getByRole("button", { name: "Put all 2 away" }).click();
    await question(page).getByRole("button", { name: "Put away" }).click();
    await expect(table).toContainText("Nothing unusual is open.");
    const away = region(page, "Put away, still open");
    await away.getByRole("button", { name: /^Bring back: The configurator server/ }).click();
    await expect(table.getByRole("row")).toHaveCount(2);
    await page.context().clearCookies();
    await signInFully(page, staffEmail("ops"), "/system");
    await expect(region(page, "Wrong now")).toBeVisible();
    await expect(table).toHaveCount(0);
  });

  test("N-Gen: a client's person is signed out, after what that does", async ({ page }) => {
    await signInFully(page, staffEmail("tech"));
    await page.goto(N_GEN);
    const check = region(page, "N-Gen: sign-ins to check");
    await check.getByRole("button", { name: /^Sign out: .*France/ }).click();
    await expect(question(page)).toContainText("ends every session they have in N-Gen");
    await expect(question(page)).toContainText("They can sign in again");
    await question(page).getByRole("button", { name: "Sign out" }).click();
    await expect(check.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByText("Signed out.", { exact: true })).toBeVisible();
  });

  test("N-Gen: a sign-in is fine, and a client's countries", async ({ page }) => {
    await signInFully(page, staffEmail("ops"));
    await page.goto(N_GEN);
    const check = region(page, "N-Gen: sign-ins to check");
    await expect(check.getByRole("listitem")).toHaveCount(2);
    await check.getByRole("button", { name: /^It's fine: .*France/ }).click();
    await expect(question(page)).toContainText("again for 30 days");
    await question(page).getByRole("button", { name: "It's fine" }).click();
    await expect(check.getByRole("listitem")).toHaveCount(1);

    // One with no account has nobody to sign out.
    await expect(check.getByRole("button", { name: /^Sign out/ })).toHaveCount(0);
    await expect(main(page).getByRole("link", { name: /current admin/ })).toHaveCount(2);

    await page.getByRole("button", { name: "Change the countries of Fixture Motors" }).click();
    await dialog(page).getByRole("button", { name: "Remove Egypt" }).click();
    await dialog(page).getByRole("combobox", { name: "Add a country" }).selectOption("France");
    await dialog(page).getByRole("button", { name: "Save" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(row(page, "Where each client signs in from", "Fixture Motors")).toContainText(
      "United Arab Emirates, France",
    );
  });

  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1440, 900],
  ] as const)
    for (const colorScheme of ["light", "dark"] as const)
      test.describe(`${width} px, ${colorScheme}`, () => {
        test.use({ viewport: { width, height }, colorScheme });
        test("the forms fit, targets are 44 px, axe finds nothing", async ({ page }) => {
          test.setTimeout(90_000);
          await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
          await signInFully(page, OWNER);
          for (const [name, address, button] of [
            ["problems", "/system", null],
            ["person", ALERTS, "Change on-call@studio.example.test"],
            ["pause", ALERTS, "Change the pause"],
            ["countries", N_GEN, "Change the countries of Fixture Motors"],
          ] as const) {
            await page.goto(address);
            await expect(region(page, "Wrong now")).toBeVisible();
            for (const open of button ? [false, true] : [false]) {
              if (open) await page.getByRole("button", { name: button! }).click();
              await proof(
                page,
                `system-edit-${name}${open ? "-form" : ""}-${width}-${colorScheme}`,
              );
              const layout = await page.evaluate(() => ({
                overflows: document.documentElement.scrollWidth > window.innerWidth,
                small: [...document.querySelectorAll("main button, [role=dialog] button")]
                  .filter((el) => {
                    // A checkbox is pressed on its words too.
                    const words = el.id && document.querySelector(`label[for="${el.id}"]`);
                    const box = (words || el).getBoundingClientRect();
                    return box.width > 0 && box.height > 0 && box.height < 44;
                  })
                  .map((el) => el.textContent),
              }));
              expect.soft(layout, name).toEqual({ overflows: false, small: [] });
              const { violations } = await new AxeBuilder({ page })
                .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
                .analyze();
              expect
                .soft(
                  violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
                  name,
                )
                .toEqual([]);
            }
          }
        });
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

      test("the page fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        for (const role of ["superadmin", "tech"]) {
          await page.context().clearCookies();
          await signInFully(page, staffEmail(role), "/system");
          for (const [name, address] of [
            ["configurators", "/system"],
            ["alerts", ALERTS],
            ["n-gen", N_GEN],
          ] as const) {
            await page.goto(address);
            await expect(region(page, "Wrong now")).toBeVisible();
            await proof(page, `system-${name}-${role}-${width}-${colorScheme}`);
            const layout = await page.evaluate(() => ({
              overflows: document.documentElement.scrollWidth > window.innerWidth,
              small: [
                ...document.querySelectorAll("main button, main a, main select, main summary"),
              ]
                .filter((el) => {
                  const box = el.getBoundingClientRect();
                  return box.width > 0 && box.height > 0 && (box.width < 44 || box.height < 44);
                })
                .map((el) => el.textContent),
            }));
            expect.soft(layout, `${role}, ${name}`).toEqual({ overflows: false, small: [] });
            const { violations } = await new AxeBuilder({ page })
              .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
              .analyze();
            expect
              .soft(
                violations.map(
                  (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
                ),
                `${role}, ${name}`,
              )
              .toEqual([]);
          }
        }
      });
    });
  }
}
