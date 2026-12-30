// "Your profile" (A7b) in a real browser, against the built admin and the contract fake with admin-mutate's own
// handler: one's own name, the current admin's as a suggestion, the line that asks for it, naming somebody on
// Staff, what each role reads, every state, the kill path, and the page with axe at 390, 768 and 1440 px in both
// themes. Made-up people only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, openAccountMenu, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [OWNER, HR, SALES] = ["superadmin", "hr", "sales"].map(staffEmail) as [
  string,
  string,
  string,
];
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const account = (page: Page) => page.getByRole("link", { name: /^Your account: / });
const field = (page: Page) => page.getByRole("textbox", { name: "Name" });
const save = (page: Page) => page.getByRole("button", { name: "Save" });
const unnamed = (email: string) =>
  control("profile", { email, changes: { display_name: null } }) as Promise<{
    display_name: string | null;
  }>;
const nameOf = async (email: string) =>
  ((await control("profile", { email })) as { display_name: string | null }).display_name;
const ASKS = "Your name isn't set, so the team can't see who made your changes.";

test.beforeEach(async () => {
  await control("reset");
  await control("own-profile", { enabled: true });
});

test("no name yet: the Overview asks, the current admin's is suggested, and Save is enough", async ({
  page,
}) => {
  await unnamed(SALES);
  await control("own-profile", { suggested: "Suggested Person" });
  await signInFully(page, SALES);
  await expect(main(page).getByText(ASKS)).toBeVisible();
  await expect(account(page)).toHaveAccessibleName(`Your account: ${SALES}, Sales`);
  await proof(page, "profile-asks");
  await main(page).getByRole("link", { name: "Add your name" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your profile");
  await expect(field(page)).toHaveValue("Suggested Person");
  await expect(page.getByText(/^This is your name in the current admin/)).toBeVisible();
  // Suggested isn't saved.
  expect(await nameOf(SALES)).toBeNull();
  await save(page).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  expect(await nameOf(SALES)).toBe("Suggested Person");
  await expect(account(page)).toHaveAccessibleName("Your account: Suggested Person, Sales");
  await page.goto("/");
  await expect(account(page)).toBeVisible();
  await expect(page.getByText(ASKS)).toHaveCount(0);
});

test("a name is changed, checked, and never saved over somebody else's change", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await expect(page.getByText(ASKS)).toHaveCount(0);
  await account(page).click();
  await expect(field(page)).toHaveValue("Fixture sales");
  await expect(save(page)).toBeDisabled();
  await field(page).fill("   ");
  await save(page).click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(field(page)).toBeFocused();
  await field(page).fill(" سارة Zoë ");
  await save(page).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  expect(await nameOf(SALES)).toBe("سارة Zoë");
  // And once more without loading the page again.
  await field(page).fill("Sara Zoë");
  await save(page).click();
  await expect.poll(() => nameOf(SALES)).toBe("Sara Zoë");

  await control("profile", { email: SALES, changes: { display_name: "Set By HR" } });
  await field(page).fill("Mine");
  await save(page).click();
  await expect(main(page).getByRole("alert")).toContainText("Somebody else changed this first");
  expect(await nameOf(SALES)).toBe("Set By HR");
});

test("what is read: the role in plain words, its areas, the last sign-in, and the ways out", async ({
  page,
}) => {
  await signInFully(page, SALES);
  await page.goto("/profile");
  const mine = region(page, "Your account");
  await expect(mine).toContainText(SALES);
  await expect(mine).toContainText("Looks after leads and clients.");
  await expect(mine).toContainText("30 Dec 2026, 08:15");
  await expect(mine).toContainText("On. You enter a code from your authenticator app");
  await expect(region(page, "What you can open")).toContainText("Open and changeClients");
  await expect(region(page, "What you can open")).not.toContainText("Finance");
  await expect(mine.getByRole("link", { name: "Set a password" })).toHaveAttribute(
    "href",
    "/set-password",
  );
  await mine.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signed-out$/);
});

test("Staff: owner and HR name somebody, HR never an owner, nobody else anybody", async ({
  page,
}) => {
  await control("users-flag", { enabled: true });
  await unnamed(SALES);
  await signInFully(page, HR, "/staff");
  await expect(page.getByRole("button", { name: /^Actions for Fixture superadmin/ })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: new RegExp(`Actions for .*${SALES}`) }).click();
  // HR gives a name and nothing else.
  await expect(page.getByRole("menuitem")).toHaveText(["Change name"]);
  await page.getByRole("menuitem", { name: "Change name" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter their name.")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Name" }).fill("Named By HR");
  await proof(page, "profile-staff-dialog");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved. The name is Named By HR now.")).toBeVisible();
  expect(await nameOf(SALES)).toBe("Named By HR");
  await expect(page.getByRole("button", { name: "Actions for Named By HR" })).toBeVisible();

  await page.context().clearCookies();
  await signInFully(page, OWNER, "/staff");
  await page.getByRole("button", { name: "Actions for Named By HR" }).click();
  await expect(page.getByRole("menuitem").first()).toHaveText("Change name");
});

test("before the database has it, down, and switched off", async ({ page }) => {
  await signInFully(page, SALES);
  await control("own-profile", { mode: "missing" });
  await page.goto("/profile");
  await expect(page.getByText("Your name can't be saved here yet.")).toBeVisible();
  await control("own-profile", { mode: "down" });
  await page.reload();
  await expect(main(page).getByRole("alert")).toContainText("can't be loaded right now");
  await expect(region(page, "What you can open")).toContainText("Clients");

  await control("own-profile", { mode: "normal", enabled: false });
  await unnamed(SALES);
  const asked = async () =>
    (await requestLog()).filter((r) => r.path.endsWith("/admin_own_profile")).length;
  const before = await asked();
  await page.goto("/profile");
  await expect(page.getByText("This page isn't switched on yet.")).toBeVisible();
  expect(await asked()).toBe(before);
  await page.goto("/");
  await openAccountMenu(page);
  await expect(page.getByText(ASKS)).toHaveCount(0);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await unnamed(SALES);
        await control("own-profile", { suggested: "Suggested Person" });
        await signInFully(page, SALES);
        await page.goto("/profile");
        await expect(field(page)).toHaveValue("Suggested Person");
        await proof(page, `profile-${width}-${colorScheme}`);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [...document.querySelectorAll("main button, main a, main input")].flatMap((el) => {
            const box = el.getBoundingClientRect();
            return box.width < 44 || box.height < 44 ? [el.outerHTML.slice(0, 80)] : [];
          }),
        }));
        expect.soft(layout).toEqual({ overflows: false, small: [] });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
      });
    });
  }
}
