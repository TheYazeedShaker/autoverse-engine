// A new staff member's whole way in: the owner's invite, /welcome, an emailed link asked for in this
// browser, two-step set-up and a password. And that the session Auth puts in the invite's address is
// dropped: never kept, sent, logged or used.
import { expect, test, type Page } from "@playwright/test";
import {
  control,
  enterCode,
  expectShell,
  mailbox,
  proof,
  signInFully,
  staffEmail,
} from "./helpers";
import { totp } from "./fake-stack/totp.mjs";

const OWNER = staffEmail("superadmin");
const NEW_EMAIL = "new.person@example.test";
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const WIDTHS = [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const;

test.beforeEach(async () => {
  await control("reset");
  await control("users-flag", { enabled: true });
});

async function invite(page: Page): Promise<string> {
  await signInFully(page, OWNER, "/staff");
  await page.getByRole("button", { name: "Invite user" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite user" });
  await dialog.getByLabel("Name").fill("New Person");
  await dialog.getByLabel("Work email").fill(NEW_EMAIL);
  await dialog.getByLabel("Role").selectOption({ label: "Sales" });
  await dialog.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText("Invite sent.")).toBeVisible();
  const [mail] = await mailbox(NEW_EMAIL);
  expect(mail?.type).toBe("invite");
  return mail!.link;
}

test("an invited person gets in, and the session in the invite's address goes nowhere", async ({
  page,
  browser,
}) => {
  const link = await invite(page);
  const context = await browser.newContext();
  const theirs = await context.newPage();

  // Everything this browser sends or prints, and the session Auth put in the address.
  const sent: string[] = [];
  const printed: string[] = [];
  let fragment = "";
  theirs.on("request", (r) =>
    sent.push([r.url(), r.postData() ?? "", JSON.stringify(r.headers())].join(" ")),
  );
  theirs.on("console", (m) => printed.push(m.text()));
  theirs.on("response", (r) => {
    const to = r.headers().location;
    if (to?.includes("#")) fragment = to.slice(to.indexOf("#") + 1);
  });

  await theirs.goto(link);
  await expect(heading(theirs)).toHaveText("Your admin account is ready");
  const token = new URLSearchParams(fragment).get("access_token") ?? "";
  const refresh = new URLSearchParams(fragment).get("refresh_token") ?? "";
  expect(token.length).toBeGreaterThan(50);
  await theirs.waitForLoadState("networkidle");
  expect(await theirs.evaluate(() => window.location.href)).toMatch(/\/welcome$/);
  // Nobody is signed in by it: no session cookie, nothing stored, and a page still asks to sign in.
  expect((await context.cookies()).filter((c) => c.name.startsWith("sb-"))).toEqual([]);
  expect(
    await theirs.evaluate(() => JSON.stringify([history.state, localStorage, sessionStorage])),
  ).not.toContain(refresh);
  await theirs.reload();
  expect(await theirs.evaluate(() => window.location.href)).toMatch(/\/welcome$/);

  await theirs.getByRole("link", { name: "Email me a sign-in link" }).click();
  await expect(theirs).toHaveURL(/\/sign-in\/link\?next=%2Fset-password$/);
  await theirs.getByRole("textbox", { name: "Email", exact: true }).fill(NEW_EMAIL);
  await theirs.getByRole("button", { name: "Send the link" }).click();
  await expect(theirs.getByText(/a sign-in link is on its way/)).toBeVisible();
  await theirs.goto((await mailbox(NEW_EMAIL)).at(-1)!.link);
  await theirs.getByRole("button", { name: "Set up my authenticator app" }).click();
  await enterCode(theirs, totp((await theirs.locator("code").textContent())!.trim()));
  await expect(theirs).toHaveURL(/\/set-password$/);
  await theirs.getByLabel("New password", { exact: true }).fill("fixture-only-New-passw0rd");
  await theirs.getByLabel("New password again").fill("fixture-only-New-passw0rd");
  await theirs.getByRole("button", { name: "Save the password" }).click();
  await expect(theirs.getByText("Your password is saved.")).toBeVisible();
  await theirs.getByRole("link", { name: "Back to the admin home" }).click();
  await expectShell(theirs, "New Person, Sales");

  for (const text of [...sent, ...printed]) {
    expect(text).not.toContain(token);
    expect(text).not.toContain(refresh);
  }
  await context.close();
});

test("an invite opened before, or expired, lands on the same page and says nothing of it", async ({
  page,
}) => {
  const link = await invite(page);
  await page.context().clearCookies();
  await page.goto(link);
  await page.goto(link);
  await expect(heading(page)).toHaveText("Your admin account is ready");
  await expect(page).toHaveURL(/\/welcome$/);
  await page.goto("/welcome?error=access_denied&error_code=otp_expired#error=x");
  await expect(page).toHaveURL(/\/welcome$/);
});

test("the kill path: with the admin off, the page is not there", async ({ page }) => {
  await control("flag", { enabled: false });
  expect((await page.goto("/welcome"))?.status()).toBe(404);
});

for (const [width, height] of WIDTHS) {
  test(`${width} wide: it fits, in both themes`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto("/welcome");
      const button = page.getByRole("link", { name: "Email me a sign-in link" });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await proof(page, `welcome-${width}-${colorScheme}`);
    }
  });
}
