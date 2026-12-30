// Making, changing, sending and voiding invoices, and payments, on the Finance page (A22, editing step 5) in a real
// browser, against the built admin and the contract fake with admin-mutate's own handler: the form and its sums, the
// typed number, an email that failed, that nobody can confirm or that never left, somebody else first, who is offered
// it, the kill path, and axe with the layout at 390, 768 and 1440 px in both themes. Made-up figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const FINANCE = staffEmail("finance");
const invoice = (n: number) =>
  `/finance?invoice=47000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DRAFT = "NM-2026-0009";
const asked = async (path: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(path)).length;
const main = (page: Page) => page.getByRole("main");
const open = async (page: Page, path: string, who = FINANCE) => {
  await page.context().clearCookies();
  await signInFully(page, who);
  await page.goto(path);
};
const send = async (page: Page, number = DRAFT) => {
  await main(page).getByRole("button", { name: "Send", exact: true }).click();
  const sure = page.getByRole("alertdialog", { name: `Send ${number}?` });
  await sure.getByRole("textbox").fill(number);
  await sure.getByRole("button", { name: "Send it" }).click();
  return sure;
};

test.beforeEach(async () => {
  await control("reset");
  await control("finance", { enabled: true, invoices: true });
  await control("clients", { enabled: true });
});

test("an invoice is made: the sums follow, what is missing is said, then it opens", async ({
  page,
}) => {
  await open(page, "/finance");
  await main(page).getByRole("link", { name: "New invoice" }).click();
  await expect(page.getByRole("heading", { name: "New invoice" })).toBeVisible();
  const save = page.getByRole("button", { name: "Save the draft" });
  await save.click();
  await expect(page.getByText("Choose the client.")).toBeVisible();
  await expect(page.getByText("Say what it is for.")).toBeVisible();
  expect(await asked("/rpc/admin_save_invoice")).toBe(0);

  await page.getByRole("combobox", { name: "Client" }).selectOption("Late Cars");
  // In the currency this client pays in.
  await expect(page.getByRole("combobox", { name: "Currency" })).toHaveValue("EGP");
  await page.getByRole("combobox", { name: "Currency" }).selectOption("US dollars");
  const first = page.getByRole("group", { name: "Line 1" });
  await first.getByRole("textbox", { name: "What", exact: true }).fill("Setup");
  await first.getByRole("textbox", { name: "How many" }).fill("2");
  await first.getByRole("textbox", { name: "Each" }).fill("50.25");
  await page.getByRole("button", { name: "Add a line" }).click();
  const second = page.getByRole("group", { name: "Line 2" });
  await second.getByRole("textbox", { name: "What", exact: true }).fill("Less");
  await second.getByRole("textbox", { name: "How many" }).fill("1.5");
  await second.getByRole("textbox", { name: "Each" }).fill("-10.01");
  await expect(page.getByRole("region", { name: "What it is for" })).toContainText("$97.45");
  await save.click();
  await expect(page.getByRole("heading", { name: "NM-2026-0010" })).toBeVisible();
  await expect(main(page)).toContainText("$97.45");
  await expect(main(page)).toContainText("Late Cars");
});

test("a draft is changed, and a line that a contract put there says so", async ({ page }) => {
  await open(page, invoice(9));
  await main(page).getByRole("link", { name: "Change" }).click();
  await expect(page.getByRole("heading", { name: `Change ${DRAFT}` })).toBeVisible();
  await expect(page.getByText(/next automatic draft bills it again/)).toHaveCount(1);
  await page
    .getByRole("group", { name: "Line 1" })
    .getByRole("textbox", { name: "Each" })
    .fill("1000");
  await page.getByRole("button", { name: "Remove line 2" }).click();
  await page.getByRole("button", { name: "Save the draft" }).click();
  await expect(page.getByRole("heading", { name: DRAFT, exact: true })).toBeVisible();
  await expect(main(page)).toContainText("$1,000");
  // One that was sent has no form.
  await page.goto(`${invoice(7)}&change=1`);
  await expect(page.getByText(/isn't a draft any more/)).toBeVisible();
});

test("a draft is sent once, with its number typed, to the address shown", async ({ page }) => {
  await open(page, invoice(9));
  await main(page).getByRole("button", { name: "Send", exact: true }).click();
  const sure = page.getByRole("alertdialog", { name: `Send ${DRAFT}?` });
  await expect(sure).toContainText("bills@example.test, for $1,777.50");
  await sure.getByRole("textbox").fill("NM-2026-0008");
  await sure.getByRole("button", { name: "Send it" }).click();
  await expect(sure.getByText("That isn't this invoice's number.")).toBeVisible();
  expect(await asked("/rpc/admin_send_invoice")).toBe(0);
  await sure.getByRole("textbox").fill(DRAFT);
  await sure.getByRole("button", { name: "Send it" }).click();
  await expect(page.getByText("Sent to bills@example.test.")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Record a payment" })).toBeVisible();
  expect(await asked("/api/internal/invoice-send")).toBe(1);
});

test("an email that didn't go leaves a draft; one that never started too", async ({ page }) => {
  await control("finance", { server: { send: "failed" } });
  await open(page, invoice(9));
  let sure = await send(page);
  await expect(sure.getByRole("alert")).toContainText("It is a draft again");
  await sure.getByRole("button", { name: "Cancel" }).click();
  await expect(main(page).getByRole("button", { name: "Send", exact: true })).toBeVisible();
  await control("finance", { server: { send: "no_email" } });
  sure = await send(page);
  await expect(sure.getByRole("alert")).toContainText("Email isn't set up");
  await sure.getByRole("button", { name: "Cancel" }).click();
  await expect(main(page).getByRole("button", { name: "Send", exact: true })).toBeVisible();
  expect(await asked("/api/internal/invoice-send")).toBe(2);
});

test("an email nobody can confirm waits for a person, and isn't sent again", async ({ page }) => {
  await control("finance", { server: { send: "unknown" } });
  await open(page, invoice(9));
  const sure = await send(page);
  await expect(sure.getByRole("alert")).toContainText("Don't send it again");
  await expect(sure.getByRole("button", { name: "Send it" })).toHaveCount(0);
  await sure.getByRole("button", { name: "Close" }).click();
  const email = page.getByRole("region", { name: "The email" });
  await expect(email).toContainText("Nobody can confirm");
  for (const name of ["Send", "Void"])
    await expect(main(page).getByRole("button", { name, exact: true })).toHaveCount(0);
  await email.getByRole("button", { name: "Make it a draft again" }).click();
  const back = page.getByRole("alertdialog");
  await expect(back).toContainText("a second email would be a second bill");
  await back.getByRole("button", { name: "Make it a draft again" }).click();
  await expect(page.getByText("It is a draft again.")).toBeVisible();
  await expect(email).toHaveCount(0);
  expect(await asked("/api/internal/invoice-send")).toBe(1);

  // Taken, and no answer: it may be on its way.
  await control("finance", { server: { send: "drop" } });
  await (await send(page)).getByRole("button", { name: "Close" }).click();
  await expect(email).toContainText("on its way");
  await expect(email.getByRole("link", { name: "Look again" })).toBeVisible();
  await expect(email.getByRole("button")).toHaveCount(0);
});

test("a payment is recorded and voided, then the invoice", async ({ page }) => {
  await open(page, invoice(7));
  await main(page).getByRole("button", { name: "Record a payment" }).click();
  const pay = page.getByRole("dialog", { name: "A payment for NM-2026-0007" });
  const amount = pay.getByRole("textbox", { name: "Amount, in US dollars" });
  await expect(amount).toHaveValue("777");
  await amount.fill("778");
  await pay.getByRole("button", { name: "Record it" }).click();
  await expect(pay.getByText("That is more than the $777 still owed.")).toBeVisible();
  await amount.fill("77.50");
  await pay.getByRole("textbox", { name: "Reference" }).fill("R-1");
  await pay.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByText("Recorded.")).toBeVisible();
  const payments = page.getByRole("region", { name: "Payments" });
  await expect(payments).toContainText("R-1");
  await expect(main(page)).toContainText("Part paid");
  // One with a payment on it isn't voided.
  await expect(main(page).getByRole("button", { name: "Void", exact: true })).toHaveCount(0);

  await payments.getByRole("button", { name: /^Void the payment of \$77\.50/ }).click();
  const sure = page.getByRole("alertdialog");
  await sure.getByRole("button", { name: "Void it" }).click();
  await expect(sure.getByText("Say why.")).toBeVisible();
  await sure.getByRole("textbox", { name: "Why" }).fill("Typed twice");
  await sure.getByRole("button", { name: "Void it" }).click();
  await expect(payments).toContainText("Void, not counted: Typed twice");

  await main(page).getByRole("button", { name: "Void", exact: true }).click();
  await expect(sure).toContainText("isn't told");
  await sure.getByRole("textbox", { name: "Why" }).fill("Wrong client");
  await sure.getByRole("button", { name: "Void it" }).click();
  await expect(sure.getByText("That isn't this invoice's number.")).toBeVisible();
  await sure.getByRole("textbox", { name: /^Type NM-2026-0007/ }).fill("NM-2026-0007");
  await sure.getByRole("button", { name: "Void it" }).click();
  await expect(page.getByText("It is void.")).toBeVisible();
  await expect(main(page)).toContainText("Wrong client");
});

test("somebody else first, and not deployed yet, each say so", async ({ page }) => {
  await open(page, invoice(7));
  await main(page).getByRole("button", { name: "Record a payment" }).click();
  await control("finance", {
    other: {
      name: "admin_record_payment",
      args: {
        p_invoice_id: "47000000-0000-4000-8000-000000000007",
        p_amount: 1,
        p_paid_on: "2026-12-30",
        p_method: "cash",
        p_reference: null,
        p_note: null,
        p_expected_updated_at: "2026-12-01T10:00:00.123456+00:00",
      },
    },
  });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Record it" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Somebody else changed this first");
  // The page behind it has the new one by now: pressing again still doesn't record it over that.
  await expect(page.locator("main")).toContainText("$776");
  await dialog.getByRole("button", { name: "Record it" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Somebody else changed this first");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.goto(invoice(9));
  await control("admin-mutate", { mode: "missing" });
  const sure = await send(page);
  await expect(sure.getByRole("alert")).toContainText("isn't switched on yet");
  expect(await asked("/api/internal/invoice-send")).toBe(0);
});

test("the nightly work is run now, after a question", async ({ page }) => {
  await open(page, "/finance");
  const run = main(page).getByRole("button", { name: "Run the nightly work now" });
  await run.click();
  const sure = page.getByRole("alertdialog");
  await expect(sure).toContainText("Nothing is sent to a client");
  await sure.getByRole("button", { name: "Run it" }).click();
  await expect(page.getByText("Done: 2 new drafts, 1 newly late.")).toBeVisible();
  await control("finance", { server: { run: "running" } });
  await run.click();
  await sure.getByRole("button", { name: "Run it" }).click();
  await expect(sure.getByRole("alert")).toContainText("already running");
});

test("an advisor is offered no change, and switched off nobody is", async ({ page }) => {
  await open(page, invoice(9), staffEmail("advisor"));
  await expect(page.getByRole("heading", { name: DRAFT })).toBeVisible();
  await expect(main(page).getByRole("button")).toHaveCount(0);
  await expect(main(page).getByRole("link", { name: "Change" })).toHaveCount(0);
  await page.goto("/finance?invoice=new");
  await expect(page.getByText("Your role can't change invoices.")).toBeVisible();

  await control("finance", { invoices: false });
  const before = await asked("/rpc/admin_invoice_to_edit");
  await open(page, invoice(9));
  await expect(page.getByRole("link", { name: /^Check and send/ })).toHaveAttribute(
    "target",
    "_blank",
  );
  await expect(main(page).getByRole("button")).toHaveCount(0);
  // The new form's address is the page.
  await page.goto("/finance?invoice=new");
  await expect(page.getByRole("link", { name: /^New invoice/ })).toHaveAttribute(
    "target",
    "_blank",
  );
  expect(await asked("/rpc/admin_invoice_to_edit")).toBe(before);
  expect(await asked("/rpc/admin_invoice_form")).toBeLessThanOrEqual(1);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the pages and each question, ${colorScheme}: fit, 44 px targets, axe finds nothing`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await control("finance", { server: { send: "unknown" } });
    await open(page, invoice(9));
    const sure = await send(page);
    await expect(sure.getByRole("alert")).toContainText("Don't send it again");
    await sure.getByRole("button", { name: "Close" }).click();
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const [shot, path, press] of [
        ["page", "/finance", null],
        ["new", "/finance?invoice=new", "Save the draft"],
        ["change", `${invoice(8)}&change=1`, null],
        ["email", invoice(9), null],
        ["sent", invoice(4), null],
        ["pay", invoice(7), "Record a payment"],
        ["void", invoice(7), "Void"],
      ] as const) {
        await page.goto(path);
        await expect(main(page).getByRole("heading").first()).toBeVisible();
        if (press) await main(page).getByRole("button", { name: press, exact: true }).click();
        await proof(page, `invoices-edit-${shot}-${width}-${colorScheme}`);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          small: [
            ...document.querySelectorAll(
              ":is(main, [role=dialog], [role=alertdialog]) :is(a, button, select, summary)",
            ),
          ]
            .map((el) => [el.textContent, el.getBoundingClientRect()] as const)
            .filter(([, b]) => b.width > 1 && (b.width < 44 || b.height < 44))
            .map(([text]) => text),
        }));
        expect.soft(layout, `${shot} ${width}`).toEqual({ overflows: false, small: [] });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect
          .soft(
            violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
            `${shot} ${width}`,
          )
          .toEqual([]);
      }
    }
  });
}
