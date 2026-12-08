// A3a's journeys in a real browser, against the built admin and the contract fake.
import { expect, test } from "@playwright/test";
import {
  codeFor,
  control,
  enterCode,
  mailbox,
  passwordStep,
  proof,
  requestLog,
  signInFully,
  staffEmail,
  submitPassword,
} from "./helpers";

const OPS = staffEmail("ops");
const VIEWER = staffEmail("read_only");
const heading = (page: import("@playwright/test").Page) => page.getByRole("heading", { level: 1 });

test.beforeEach(async () => {
  await control("reset");
});

test("password and TOTP land on the placeholder home, named and with the role", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
  await proof(page, "01-sign-in");
  await submitPassword(page, OPS);
  await expect(page).toHaveURL(/\/sign-in\/verify$/);
  await expect(heading(page)).toHaveText("Two-step sign-in");
  await proof(page, "02-totp-step");
  await enterCode(page, codeFor(OPS));
  await expect(page).toHaveURL(/\/$/);
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
  await proof(page, "03-signed-in-home");
});

test("at aal1 (password only), every staff page sends the person back to the TOTP step", async ({
  page,
}) => {
  await passwordStep(page, OPS);
  for (const path of ["/", "/system", "/set-password"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in\/verify/);
    await expect(heading(page)).toHaveText("Two-step sign-in");
  }
  await proof(page, "04-aal1-refused");
});

test("a wrong code is refused with a sentence and no way in", async ({ page }) => {
  await passwordStep(page, OPS);
  await enterCode(page, "000000");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "That code didn't work. Use the newest code from your app.",
  );
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in\/verify/);
});

test("a viewer is refused the System area with a plain page, and still has home", async ({
  page,
}) => {
  await signInFully(page, VIEWER);
  await expect(heading(page)).toHaveText("Signed in as Fixture read only · Viewer");
  await page.goto("/system");
  await expect(page).toHaveURL(/\/no-access$/);
  await expect(heading(page)).toHaveText("You don't have access to this.");
  await proof(page, "05-viewer-refused-system");
  await page.getByRole("link", { name: "Go to the admin home" }).click();
  await expect(heading(page)).toHaveText("Signed in as Fixture read only · Viewer");
});

test("operations may open the System area", async ({ page }) => {
  await signInFully(page, OPS, "/system");
  await expect(page).toHaveURL(/\/system$/);
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
});

test("the emailed link signs in, then asks for the code", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Email me a sign-in link" }).click();
  await expect(heading(page)).toHaveText("Email me a link");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(OPS);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(
    page.getByText("If that email belongs to a staff account, a sign-in link is on its way."),
  ).toBeVisible();
  const [mail] = await mailbox(OPS);
  expect(mail?.type).toBe("magiclink");
  await page.goto(mail!.link);
  await expect(page).toHaveURL(/\/sign-in\/verify$/);
  await enterCode(page, codeFor(OPS));
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
});

test("an unknown email gets the same answer, and no email", async ({ page }) => {
  await page.goto("/sign-in/link");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("nobody@staff.example.test");
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(
    page.getByText("If that email belongs to a staff account, a sign-in link is on its way."),
  ).toBeVisible();
  expect(await mailbox("nobody@staff.example.test")).toEqual([]);
});

test("an expired link shows the link-expired page", async ({ page }) => {
  await page.goto("/sign-in/link");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(OPS);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByText(/a sign-in link is on its way/)).toBeVisible();
  await control("expire-links");
  const [mail] = await mailbox(OPS);
  await page.goto(mail!.link);
  await expect(page).toHaveURL(/\/link-expired$/);
  await expect(heading(page)).toHaveText("This link has expired or has already been used.");
  await expect(page.getByRole("link", { name: "Send a new link" })).toHaveAttribute(
    "href",
    "/sign-in/link",
  );
});

test("a link used twice is expired the second time", async ({ page }) => {
  await page.goto("/sign-in/link");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(OPS);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByText(/a sign-in link is on its way/)).toBeVisible();
  const [mail] = await mailbox(OPS);
  await page.goto(mail!.link);
  await expect(page).toHaveURL(/\/sign-in\/verify$/);
  await page.goto(mail!.link);
  await expect(page).toHaveURL(/\/link-expired$/);
});

test("sign-out ends the session and says so", async ({ page }) => {
  await signInFully(page, OPS);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signed-out$/);
  await expect(heading(page)).toHaveText("You're signed out of the admin.");
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("signing out is a POST: a link to /sign-out can't sign anyone out", async ({ page }) => {
  await signInFully(page, OPS);
  const res = await page.goto("/sign-out");
  expect(res?.status()).toBe(405);
  await page.goto("/");
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
});

test("a sign-out posted from another site, or a sibling subdomain, is refused", async ({
  page,
}) => {
  await signInFully(page, OPS);
  for (const site of ["cross-site", "same-site"]) {
    const res = await page.request.post("/sign-out", {
      headers: { "sec-fetch-site": site },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(403);
  }
  await page.goto("/");
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
});

test("without Sec-Fetch-Site (older browsers), the Origin decides the sign-out", async ({
  page,
}) => {
  await signInFully(page, OPS);
  const post = (origin: string) =>
    page.request.post("/sign-out", { headers: { origin }, maxRedirects: 0 });
  // Another site's Origin is refused, and the person stays signed in.
  expect((await post("https://elsewhere.example.test")).status()).toBe(403);
  await page.goto("/");
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
  // `Origin: null` is what the admin's own form sends under its no-referrer policy: it signs out.
  expect((await post("null")).status()).toBe(303);
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a token-hash link is never accepted: only the browser that asked for a link can use it", async ({
  page,
  context,
}) => {
  // A real, unused link token, sent the way a token-hash email template would.
  await page.goto("/sign-in/link");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(OPS);
  await page.getByRole("button", { name: "Send the link" }).click();
  await expect(page.getByText(/a sign-in link is on its way/)).toBeVisible();
  const [mail] = await mailbox(OPS);
  const token = new URL(mail!.link).searchParams.get("token") ?? "";
  await page.goto(`/auth/callback?token_hash=${encodeURIComponent(token)}&type=magiclink`);
  await expect(page).toHaveURL(/\/link-expired$/);
  // Auth was never asked to verify it, and no session was made.
  expect((await requestLog()).filter((r) => r.path === "/auth/v1/verify")).toEqual([]);
  const sessionCookies = (await context.cookies()).filter((c) =>
    /-auth-token(\.\d+)?$/.test(c.name),
  );
  expect(sessionCookies).toEqual([]);
  // The token was left untouched: the real PKCE link still signs this browser in.
  await page.goto(mail!.link);
  await expect(page).toHaveURL(/\/sign-in\/verify$/);
});

test("pages carry a nonce script policy and HSTS, and sign-in runs under them", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  const res = await page.goto("/sign-in");
  const headers = res?.headers() ?? {};
  const csp = headers["content-security-policy"] ?? "";
  // Exactly this in production: no inline script, no eval.
  expect(csp).toMatch(/(^|; )script-src 'self' 'nonce-[^' ]+' 'strict-dynamic'(;|$)/);
  expect(headers["strict-transport-security"]).toBe("max-age=63072000; includeSubDomains");
  // Next stamped this request's nonce on every script it wrote.
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  const scriptNonces = await page.evaluate(() =>
    Array.from(document.scripts, (script) => script.nonce),
  );
  expect(scriptNonces.length).toBeGreaterThan(0);
  for (const scriptNonce of scriptNonces) expect(scriptNonce).toBe(nonce);
  await submitPassword(page, OPS);
  await enterCode(page, codeFor(OPS));
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
  expect(violations).toEqual([]);
});

test("someone whose access is switched off is signed out with a sentence", async ({ page }) => {
  await page.goto("/sign-in");
  await submitPassword(page, "switched-off@staff.example.test");
  await expect(page).toHaveURL(/\/signed-out\?reason=inactive$/);
  await expect(heading(page)).toHaveText(
    "Your admin access is switched off, so you've been signed out.",
  );
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("access switched off mid-session signs the person out on their next page", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await control("profile", { email: OPS, changes: { active: false } });
  await page.goto("/");
  await expect(page).toHaveURL(/\/signed-out\?reason=inactive$/);
  await expect(heading(page)).toHaveText(
    "Your admin access is switched off, so you've been signed out.",
  );
});

for (const email of ["no-profile@staff.example.test", "brand-user@brand.example.test"]) {
  test(`${email.split("@")[0]}: no admin access, signed out with a sentence before any code`, async ({
    page,
  }) => {
    await page.goto("/sign-in");
    await submitPassword(page, email);
    await expect(page).toHaveURL(/\/signed-out\?reason=not_staff$/);
    await expect(heading(page)).toHaveText(
      "This account doesn't have admin access, so you've been signed out.",
    );
  });
}

test("/auth/end can't sign out someone who still has access", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto("/auth/end?reason=inactive");
  await page.goto("/");
  await expect(heading(page)).toHaveText("Signed in as Fixture ops · Operations");
});

test("staff without a factor set one up at the TOTP step, then sign in", async ({ page }) => {
  await passwordStep(page, "new-staff@staff.example.test");
  await expect(heading(page)).toHaveText("Set up two-step sign-in");
  await page.getByRole("button", { name: "Set up my authenticator app" }).click();
  await expect(
    page.getByRole("img", { name: "A QR code for your authenticator app" }),
  ).toBeVisible();
  const secret = (await page.locator("code").textContent())?.trim() ?? "";
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
  const { totp } = await import("./fake-stack/totp.mjs");
  await enterCode(page, totp(secret));
  await expect(heading(page)).toHaveText("Signed in as Fixture new staff · Operations");
});

test("Google signs in, then asks for the code", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(/\/sign-in\/verify$/);
  await enterCode(page, codeFor("google-user@staff.example.test"));
  await expect(heading(page)).toHaveText("Signed in as Fixture Google user · Tech");
});

test("a wrong password is refused without saying whether the email exists", async ({ page }) => {
  await page.goto("/sign-in");
  await submitPassword(page, OPS, "not-the-password");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "That email and password don't match.",
  );
  await submitPassword(page, "nobody@staff.example.test", "not-the-password");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "That email and password don't match.",
  );
});

test("too many wrong passwords show the too-many-attempts page", async ({ page }) => {
  await page.goto("/sign-in");
  for (let i = 0; i < 5; i++) {
    await submitPassword(page, OPS, `wrong-${i}`);
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  }
  await submitPassword(page, OPS, "wrong-again");
  await expect(page).toHaveURL(/\/too-many-attempts$/);
  await expect(heading(page)).toHaveText(
    "There have been too many attempts, so wait a few minutes before trying again.",
  );
});

test("set a password, from the home page", async ({ page }) => {
  await signInFully(page, OPS);
  await page.getByRole("link", { name: "Set a password" }).click();
  await page
    .getByRole("textbox", { name: "New password", exact: true })
    .fill("a-new-fixture-passphrase");
  await page
    .getByRole("textbox", { name: "New password again", exact: true })
    .fill("a-new-fixture-passphrase");
  await page.getByRole("button", { name: "Save the password" }).click();
  await expect(page.getByText("Your password is saved.")).toBeVisible();
});

test("next only ever goes to a known admin page", async ({ page }) => {
  await signInFully(page, OPS, "//evil.example");
  await expect(page).toHaveURL(/^http:\/\/localhost:3100\/$/);
});

test.describe("the kill path", () => {
  test("admin_portal off: every route answers 404, sign-in included", async ({ page }) => {
    await control("flag", { enabled: false });
    for (const path of [
      "/sign-in",
      "/sign-in/verify",
      "/auth/callback?code=x",
      "/",
      "/system",
      "/no-access",
    ]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    await control("flag", { enabled: true });
    expect((await page.goto("/sign-in"))?.status()).toBe(200);
  });

  test("admin_portal off mid-session: the signed-in person gets 404 too", async ({ page }) => {
    await signInFully(page, OPS);
    await control("flag", { enabled: false });
    expect((await page.goto("/"))?.status()).toBe(404);
  });
});
