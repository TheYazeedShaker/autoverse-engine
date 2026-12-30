// The Users page (A7b) in a real browser, against the built admin, the contract fake and
// staff-admin's own handler: the critical flow (invite, switch off, reset, switch on, each with its
// audit row), the kill path, who sees what, a missing function, a session that ends part-way, the
// layout at 390, 768 and 1440 px, and axe and reduced motion. Fixture accounts only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, passwordStep, proof, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const HR = staffEmail("hr");
const NEW_EMAIL = "new.person@example.test";
/** The brief's widths (rule B), each with a usual height. Test inputs. */
const WIDTHS = [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const;

const users = (page: Page) => page.getByRole("region", { name: "Users" });
const row = (page: Page, name: string) => users(page).getByRole("row").filter({ hasText: name });
const actionsFor = (page: Page, name: string) =>
  users(page).getByRole("button", { name: `Actions for ${name}` });
const notice = (page: Page, text: string) =>
  page.getByRole("main").getByRole("status").filter({ hasText: text });
const audit = async () =>
  ((await control("audit")) as { action: string }[]).map((r) => r.action.split(".")[1]);

async function choose(page: Page, name: string, action: string) {
  await actionsFor(page, name).click();
  await page.getByRole("menuitem", { name: action }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
}
const confirm = (page: Page, action: string) =>
  page.getByRole("alertdialog").getByRole("button", { name: action, exact: true }).click();

test.beforeEach(async () => {
  await control("reset");
  await control("users-flag", { enabled: true });
});

test("beside each person, what their role lets them see", async ({ page }) => {
  await signInFully(page, OWNER, "/staff");
  await expect(row(page, "Fixture finance")).toContainText(/Changes \d+, views \d+ areas/);
  await row(page, "Fixture finance").locator("summary").click();
  await expect(row(page, "Fixture finance")).toContainText(/Change: .*Finance/);
  await expect(row(page, "Fixture finance")).toContainText(/View: .*Clients|Change: .*Clients/);
});

test("the critical flow: invite, switch off, reset two-step, switch on, each in the audit trail", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/staff");
  await expectShell(page, "Fixture superadmin, Owner", "Staff");
  await expect(row(page, "Fixture superadmin")).toContainText("you");
  await expect(actionsFor(page, "Fixture superadmin")).toHaveCount(0);

  // Invite: the new person is in the list without a reload.
  await page.getByRole("button", { name: "Invite user" }).click();
  const invite = page.getByRole("dialog", { name: "Invite user" });
  await invite.getByLabel("Name").fill("New Person");
  await invite.getByLabel("Work email").fill(NEW_EMAIL);
  await invite.getByLabel("Role").selectOption({ label: "Sales" });
  await invite.getByRole("button", { name: "Send invite" }).click();
  await expect(notice(page, "Invite sent.")).toBeVisible();
  await expect(row(page, "New Person")).toContainText("Sales");
  await expect(page.getByRole("button", { name: "Invite user" })).toBeFocused();

  // Switch off: Cancel changes nothing; then it asks, does it, and says so.
  await choose(page, "Fixture sales", "Switch off");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(actionsFor(page, "Fixture sales")).toBeFocused();
  await expect(row(page, "Fixture sales")).toContainText("Active");
  await choose(page, "Fixture sales", "Switch off");
  await confirm(page, "Switch off");
  await expect(notice(page, "Fixture sales is switched off.")).toBeVisible();
  await expect(row(page, "Fixture sales")).toContainText("Switched off");

  // Change a role: what the new one can do, then done, and the list agrees.
  await actionsFor(page, "Fixture artist").click();
  await page.getByRole("menuitem", { name: "Change role" }).click();
  const role = page.getByRole("dialog", { name: "Change the role of Fixture artist" });
  await role.getByLabel("New role").selectOption({ label: "Marketing" });
  await expect(role.getByText("Change: Brochures")).toBeVisible();
  await role.getByRole("button", { name: "Change role" }).click();
  await expect(notice(page, "Fixture artist is Marketing now.")).toBeVisible();
  await expect(row(page, "Fixture artist")).toContainText("Marketing");
  await expect(actionsFor(page, "Fixture artist")).toBeFocused();

  await choose(page, "Fixture ops", "Reset two-step sign-in");
  await confirm(page, "Reset two-step sign-in");
  await expect(notice(page, "Two-step sign-in reset for Fixture ops.")).toBeVisible();

  await choose(page, "Fixture sales", "Switch on");
  await confirm(page, "Switch on");
  await expect(row(page, "Fixture sales")).toContainText("Active");

  expect(await audit()).toEqual([
    "invite",
    "switch_off",
    "change_role",
    "reset_totp",
    "sign_out",
    "switch_on",
  ]);
});

test("switching someone off ends their access at once", async ({ page, browser }) => {
  const theirs = await (await browser.newContext()).newPage();
  await signInFully(theirs, HR, "/staff");
  await expect(users(theirs)).toBeVisible();
  await signInFully(page, OWNER, "/staff");
  await choose(page, "Fixture hr", "Switch off");
  await confirm(page, "Switch off");
  await expect(row(page, "Fixture hr")).toContainText("Switched off");
  await theirs.goto("/staff");
  await expect(theirs).toHaveURL(/\/(signed-out|sign-in)/);
  await theirs.context().close();
});

test("emails, last active and the pending invite, for owner and HR", async ({ page }) => {
  for (const who of [HR, OWNER]) {
    await page.context().clearCookies();
    await signInFully(page, who, "/staff");
    await expect(row(page, "Fixture sales")).toContainText(staffEmail("sales"));
    await expect(row(page, "Fixture sales")).toContainText(/ago|[A-Z][a-z]{2}$/);
    await expect(row(page, "invited@staff.example.test")).toContainText("invite pending");
  }
  await expect(users(page).getByText("1 invite pending", { exact: false })).toBeVisible();
});

test("a role changed takes effect on the person's next page", async ({ page, browser }) => {
  const theirs = await (await browser.newContext()).newPage();
  await signInFully(theirs, HR, "/staff");
  await signInFully(page, OWNER, "/staff");
  await actionsFor(page, "Fixture hr").click();
  await page.getByRole("menuitem", { name: "Change role" }).click();
  await page.getByRole("dialog").getByLabel("New role").selectOption({ label: "Viewer" });
  await page.getByRole("dialog").getByRole("button", { name: "Change role" }).click();
  await expect(notice(page, "Fixture hr is Viewer now.")).toBeVisible();
  await theirs.goto("/staff");
  await expect(theirs).toHaveURL(/\/no-access$/);
  await theirs.context().close();
});

test("a database without the new functions: the page is as it was before them", async ({
  page,
}) => {
  await control("staff-reads", { mode: "missing" });
  await signInFully(page, OWNER, "/staff");
  await expect(
    page.getByText("Changing someone's role isn't available on this page yet."),
  ).toBeVisible();
  await expect(users(page).getByRole("columnheader", { name: "Last active" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "What each role can see" })).toBeVisible();
  await actionsFor(page, "Fixture sales").click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "Resend invite",
    "Reset two-step sign-in",
    "Switch off",
  ]);
});

test("the new reads fail: the list stays, and each part says so", async ({ page }) => {
  await control("staff-reads", { mode: "down" });
  await signInFully(page, OWNER, "/staff");
  await expect(row(page, "Fixture sales")).toBeVisible();
  await expect(page.getByText("Emails and last activity can't be loaded right now.")).toBeVisible();
  await expect(page.getByText("What each role can see can't be loaded right now.")).toBeVisible();
});

test("a refusal stays in the dialog, and nothing changes", async ({ page }) => {
  // Without the accounts nobody knows who is pending, so the invite is offered and the server refuses.
  await control("staff-reads", { mode: "missing" });
  await signInFully(page, OWNER, "/staff");
  await choose(page, "Fixture ops", "Resend invite");
  await confirm(page, "Resend invite");
  await expect(page.getByRole("alertdialog").getByRole("alert")).toHaveText(
    "This person has already accepted the invite and signed in.",
  );
  expect(await audit()).toEqual([]);
});

test("HR reads the list and the roles, with no actions; other roles can't open the page", async ({
  page,
}) => {
  await signInFully(page, HR, "/staff");
  await expect(row(page, "Fixture sales")).toBeVisible();
  await expect(users(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByText("Only an owner can invite people")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What each role can see" })).toBeVisible();
  await page.goto("/access");
  await expect(page).toHaveURL(/\/no-access$/);
  await page.context().clearCookies();
  await signInFully(page, staffEmail("ops"));
  await page.goto("/staff");
  await expect(page).toHaveURL(/\/no-access$/);
});

test("the owner's Access page shows the same role table", async ({ page }) => {
  await signInFully(page, OWNER, "/access");
  await expectShell(page, "Fixture superadmin, Owner", "Access");
  await expect(page.getByRole("heading", { name: "What each role can see" })).toBeVisible();
});

for (const mode of ["missing", "unconfigured"]) {
  test(`staff-admin ${mode}: the page says so and stays readable`, async ({ page }) => {
    await control("staff-admin", { mode });
    await signInFully(page, OWNER, "/staff");
    await expect(page.getByText("isn't switched on yet")).toBeVisible();
    await expect(row(page, "Fixture sales")).toBeVisible();
    await expect(page.getByRole("button", { name: "Invite user" })).toBeDisabled();
    await expect(actionsFor(page, "Fixture sales")).toHaveCount(0);
  });
}

test("the answer is lost: never said to be done, and the list shows what is true", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/staff");
  await control("staff-admin", { mode: "lost" });
  await choose(page, "Fixture sales", "Switch off");
  await confirm(page, "Switch off");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("alert")).toContainText("couldn't confirm whether this happened");
  await expect(dialog.getByRole("button")).toHaveText(["Close"]);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(notice(page, "is switched off")).toHaveCount(0);
  await expect(row(page, "Fixture sales")).toContainText("Switched off");
});

test("the list can't be read: one plain sentence, and the roles still show", async ({ page }) => {
  await signInFully(page, OWNER, "/staff");
  await control("staff-list-down", { enabled: true });
  await page.reload();
  await expect(page.getByText("The staff list can't be loaded right now.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What each role can see" })).toBeVisible();
});

test("two-step sign-in is needed again part-way: the person is sent to it, and nothing changes", async ({
  page,
  browser,
}) => {
  await signInFully(page, OWNER, "/staff");
  await choose(page, "Fixture sales", "Switch off");
  // The same person's session at password only (aal1) takes the place of the two-step one.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await passwordStep(otherPage, OWNER);
  await page.context().clearCookies();
  await page.context().addCookies(await other.cookies());
  await other.close();
  await confirm(page, "Switch off");
  await expect(page).toHaveURL(/\/sign-in\/verify/);
  expect(await audit()).toEqual([]);
});

test("the session ends part-way: to sign-in, and nothing changes", async ({ page }) => {
  await signInFully(page, OWNER, "/staff");
  await choose(page, "Fixture sales", "Switch off");
  await page.context().clearCookies();
  await confirm(page, "Switch off");
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await audit()).toEqual([]);
});

test("the kill path: off, both pages go back to their one line and an open dialog can do nothing", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/staff");
  await choose(page, "Fixture sales", "Switch off");
  await control("users-flag", { enabled: false });
  await confirm(page, "Switch off");
  await expect(page.getByRole("alertdialog").getByRole("alert")).toHaveText(
    "This page is switched off. Nothing was changed.",
  );
  expect(await audit()).toEqual([]);
  for (const [path, line] of [
    ["/staff", "Staff arrives in A7b."],
    ["/access", "Access arrives in A7b."],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(line)).toBeVisible();
    await expect(page.getByRole("region")).toHaveCount(0);
  }
});

for (const [width, height] of WIDTHS) {
  test(`${width} wide: nothing scrolls sideways and every target is 44 px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // No transitions, so a screenshot just after a theme change is not half-way.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signInFully(page, OWNER, "/staff");
    await expect(actionsFor(page, "Fixture sales")).toBeVisible();
    const problems = () =>
      page.evaluate(() => {
        const found: string[] = [];
        if (document.documentElement.scrollWidth > window.innerWidth) found.push("overflow");
        for (const el of document.querySelectorAll<HTMLElement>(
          "main button, [role=dialog] button, [role=dialog] input, [role=dialog] select, [role=menuitem]",
        )) {
          const box = el.getBoundingClientRect();
          if (box.width > 0 && (box.width < 44 || box.height < 44))
            found.push(`${el.textContent} ${box.width}x${box.height}`);
        }
        return found;
      });
    expect(await problems()).toEqual([]);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await proof(page, `users-${width}-${scheme}`);
    }
    await actionsFor(page, "Fixture sales").click();
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await problems()).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Invite user" }).click();
    await page.getByRole("dialog").getByLabel("Role").selectOption({ label: "Operations" });
    expect(await problems()).toEqual([]);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await proof(page, `users-invite-${width}-${scheme}`);
    }
  });
}

const SCREENS: { name: string; open: (page: Page) => Promise<void> }[] = [
  {
    name: "the list",
    open: async (page) => expect(actionsFor(page, "Fixture sales")).toBeVisible(),
  },
  {
    name: "a person's menu",
    open: async (page) => {
      await actionsFor(page, "Fixture sales").click();
      await expect(page.getByRole("menu")).toBeVisible();
    },
  },
  {
    name: "the role change, with its error",
    open: async (page) => {
      await actionsFor(page, "Fixture sales").click();
      await page.getByRole("menuitem", { name: "Change role" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Change role" }).click();
      await expect(page.getByText("Choose a role.")).toBeVisible();
    },
  },
  { name: "the question", open: (page) => choose(page, "Fixture sales", "Switch off") },
  {
    name: "the invite, with its errors",
    open: async (page) => {
      await page.getByRole("button", { name: "Invite user" }).click();
      await page.getByRole("button", { name: "Send invite" }).click();
      await expect(page.getByText("Enter their name.")).toBeVisible();
    },
  },
];

for (const scheme of ["light", "dark"] as const) {
  for (const [width, height] of [WIDTHS[0], WIDTHS[2]]) {
    test(`axe: every state, ${scheme}, ${width} wide`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      await signInFully(page, OWNER, "/staff");
      for (const screen of SCREENS) {
        await page.goto("/staff");
        await screen.open(page);
        const { violations, passes } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(passes.length).toBeGreaterThan(10);
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
          screen.name,
        ).toEqual([]);
      }
    });
  }
}

test("reduced motion: nothing moves in any state", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signInFully(page, OWNER, "/staff");
  for (const screen of SCREENS) {
    await page.goto("/staff");
    await screen.open(page);
    const moving = await page.evaluate(() =>
      [...document.querySelectorAll("*")]
        .filter((el) => {
          const s = getComputedStyle(el);
          const transitions =
            s.transitionProperty !== "none" &&
            s.transitionDuration.split(",").some((d) => parseFloat(d) > 0);
          return transitions || (s.animationName !== "none" && parseFloat(s.animationDuration) > 0);
        })
        .map((el) => `${el.tagName} ${el.className}`),
    );
    expect(moving, screen.name).toEqual([]);
  }
});
