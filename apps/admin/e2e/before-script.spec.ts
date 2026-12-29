// A form used before its script has loaded, or with scripts off: a slow phone, a blocked file. The
// browser would then send the form itself, and a plain form sends its fields in the address, where
// they stay in the history and in server logs. So for every form a person can reach in that state that
// takes a secret or personal data: nothing typed is ever in an address, the page stays where it was,
// and once the script arrives the form works with what was typed.
import { expect, test, type Page, type Request } from "@playwright/test";
import { newLeads } from "./fake-stack/new-leads.mjs";
import { codeFor, control, passwordStep, signInFully, staffEmail } from "./helpers";
import { FIXTURE_PASSWORD } from "./fake-stack/fixtures.mjs";

const OPS = staffEmail("ops");
const NEW_PASSWORD = "Typed-before-the-script-1";
const NOTE = "Typed before the script";

interface FormCase {
  name: string;
  /** Signs in as far as the form needs, with scripts on. */
  before?: (page: Page) => Promise<void>;
  path: string;
  fields: [label: string, value: () => string][];
  button: string;
  /** Its part of the page is put in place by a script, so it can't be reached with scripts off. */
  streamed?: boolean;
  /** What shows the form worked, once the script is there. */
  works: (page: Page) => Promise<void>;
}

const FORMS: FormCase[] = [
  {
    name: "sign-in",
    path: "/sign-in?next=%2Fleads",
    fields: [
      ["Email", () => OPS],
      ["Password", () => FIXTURE_PASSWORD],
    ],
    button: "Sign in",
    works: (page) => expect(page).toHaveURL(/\/sign-in\/verify\?next=%2Fleads$/),
  },
  {
    name: "six-digit code",
    before: (page) => passwordStep(page, OPS),
    path: "/sign-in/verify?next=%2Fleads",
    fields: [["Six-digit code", () => codeFor(OPS)]],
    button: "Continue",
    works: (page) => expect(page).toHaveURL(/\/leads$/),
  },
  {
    name: "email link",
    path: "/sign-in/link?next=%2Fleads",
    fields: [["Email", () => OPS]],
    button: "Send the link",
    works: (page) => expect(page.getByText(/is on its way/)).toBeVisible(),
  },
  {
    name: "forgot password",
    path: "/sign-in/forgot",
    fields: [["Email", () => OPS]],
    button: "Send the link",
    works: (page) => expect(page.getByText(/is on its way/)).toBeVisible(),
  },
  {
    name: "set password",
    before: (page) => signInFully(page, OPS),
    path: "/set-password",
    fields: [
      ["New password", () => NEW_PASSWORD],
      ["New password again", () => NEW_PASSWORD],
    ],
    button: "Save the password",
    works: (page) => expect(page.getByText("Your password is saved.")).toBeVisible(),
  },
  {
    name: "a lead's note",
    before: (page) => signInFully(page, OPS),
    path: `/leads?tab=inbox&lead=${newLeads()[0]!.id}`,
    streamed: true,
    fields: [["Note", () => NOTE]],
    button: "Save note",
    works: (page) => expect(page.getByText("Note saved.")).toBeVisible(),
  },
];

/** Every request the page makes from now on. */
function record(page: Page): Request[] {
  const requests: Request[] = [];
  page.on("request", (r) => requests.push(r));
  return requests;
}

/** No typed value, plain or encoded, in any address asked for or shown; no page sent by the form. */
function expectNothingSent(page: Page, requests: Request[], path: string, values: string[]) {
  const addresses = [page.url(), ...requests.map((r) => r.url())].map((a) =>
    decodeURIComponent(a.replaceAll("+", " ")),
  );
  for (const value of values)
    for (const address of addresses) expect(address, "an address").not.toContain(value);
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
  expect(
    requests.filter((r) => r.isNavigationRequest() && r.url() !== page.url()).map((r) => r.url()),
  ).toEqual([]);
}

test.beforeEach(async () => {
  await control("reset");
  await control("leads-flag", { enabled: true });
});

for (const form of FORMS) {
  test(`${form.name}, before its script: nothing in the address, then it works`, async ({
    page,
  }) => {
    await form.before?.(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/_next/static/**/*.js*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(form.path, { waitUntil: "commit" });
    const button = page.getByRole("button", { name: form.button, exact: true });
    await expect(button).toBeVisible();
    const values = form.fields.map(([, value]) => value());
    const requests = record(page);
    for (const [i, [label]] of form.fields.entries())
      await page.getByRole("textbox", { name: label, exact: true }).fill(values[i]!);
    // Both ways a person sends a form: Enter in a field, and the button.
    const last = page.getByRole("textbox", { name: form.fields.at(-1)![0], exact: true });
    if (!form.streamed) await last.press("Enter");
    await button.click({ force: true });
    await page.waitForTimeout(500);
    expectNothingSent(page, requests, form.path, values);

    release();
    await expect(button).toBeEnabled();
    for (const [i, [label]] of form.fields.entries())
      await expect(page.getByRole("textbox", { name: label, exact: true })).toHaveValue(values[i]!);
    await button.click();
    await form.works(page);
    for (const value of values)
      for (const r of requests)
        expect(decodeURIComponent(r.url().replaceAll("+", " "))).not.toContain(value);
  });

  test(`${form.name}, sent by something else before its script: not in the address, same page`, async ({
    page,
  }) => {
    await form.before?.(page);
    await page.route("**/_next/static/**/*.js*", (route) => route.abort());
    await page.goto(form.path, { waitUntil: "commit" });
    const values = form.fields.map(([, value]) => value());
    for (const [i, [label]] of form.fields.entries())
      await page.getByRole("textbox", { name: label, exact: true }).fill(values[i]!);
    const requests = record(page);
    // As a password manager may: form.submit() asks no button.
    const [answer] = await Promise.all([
      page.waitForResponse((r) => r.request().isNavigationRequest()),
      page
        .getByRole("textbox", { name: form.fields[0]![0], exact: true })
        .evaluate((el: HTMLInputElement) => el.form!.submit()),
    ]);
    expect(answer.status()).toBe(200);
    expect(answer.request().method()).toBe("POST");
    await expect(page.getByRole("button", { name: form.button, exact: true })).toBeVisible();
    expectNothingSent(page, requests, form.path, values);
  });

  if (form.streamed) continue;
  test(`${form.name}, scripts off: nothing is sent`, async ({ page, browser }) => {
    await form.before?.(page);
    const context = await browser.newContext({
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
      baseURL: "http://localhost:3100",
    });
    const off = await context.newPage();
    const answer = await off.goto(form.path);
    // In the page's own HTML: this way of turning scripts off doesn't show <noscript>.
    expect(await answer!.text()).toContain("Turn on JavaScript in this browser to continue.");
    const values = form.fields.map(([, value]) => value());
    const requests = record(off);
    for (const [i, [label]] of form.fields.entries())
      await off.getByRole("textbox", { name: label, exact: true }).fill(values[i]!);
    await off.getByRole("button", { name: form.button, exact: true }).click({ force: true });
    await off.waitForTimeout(300);
    expectNothingSent(off, requests, form.path, values);
    await context.close();
  });
}
