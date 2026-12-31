// The clients' monthly report (A17a) in a real browser, against the built admin and the contract fake with
// admin-mutate's own handler: the list, the note, a sending and what can go wrong with one, the client's own page by its
// private link without a session, who may do what, the kill path, and axe with the layout at 390, 768 and 1440 px in
// both themes. Made-up clients and figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { REPORT_KEY } from "./fake-stack/client-reports.mjs";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OPS = staffEmail("ops");
/** The last month that is over in Cairo, as the page picks it. */
const [YEAR, NOW] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" })
  .format(new Date())
  .split("-")
  .map(Number) as [number, number];
const LAST = new Date(Date.UTC(YEAR, NOW - 2, 1));
const FIRST_DAY = LAST.toISOString().slice(0, 10);
const NAME = LAST.toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
const THIS = new Date(Date.UTC(YEAR, NOW - 1, 1)).toISOString().slice(0, 7);

const report = (id: string, month = "") =>
  `/clients?client=${id}&tab=report${month && `&month=${month}`}`;
const LINK = `/report?key=${REPORT_KEY}`;
const main = (page: Page) => page.getByRole("main");
const asked = async (path: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(path)).length;
const open = async (page: Page, path: string, who = OPS) => {
  await page.context().clearCookies();
  await signInFully(page, who);
  await page.goto(path);
};
const send = async (page: Page, button = "Send") => {
  await main(page).getByRole("button", { name: button, exact: true }).click();
  const sure = page.getByRole("alertdialog", { name: `Send Fixture Motors its ${NAME} report?` });
  await sure.getByRole("button", { name: "Send it" }).click();
  return sure;
};

test.beforeEach(async () => {
  await control("reset");
  await control("clients", { enabled: true });
  await control("reports", { enabled: true });
});

test("from the list to a sent report, and the client opens it without signing in", async ({
  page,
  browser,
}) => {
  await open(page, "/clients");
  await main(page).getByRole("link", { name: "Monthly reports" }).click();
  await expect(page.getByRole("heading", { name: "Monthly reports" })).toBeVisible();
  await expect(main(page)).toContainText("3 of 3 still to send.");
  const row = main(page).getByRole("row").filter({ hasText: "Open Trial Cars" });
  await expect(row).toContainText("None: add one first");
  await main(page).getByRole("link", { name: "Fixture Motors" }).click();

  // The report as the client will read it, and the email that carries it.
  await expect(
    page.getByRole("heading", { name: /^1,284 visits used your cars in / }),
  ).toBeVisible();
  const email = page.getByRole("region", { name: "The email" });
  // Per day when the two months aren't equally long.
  await expect(email).toContainText(
    new RegExp(`${NAME}: 1,284 visits used your cars, \\d+% more (per day )?than in`),
  );
  await expect(email).toContainText("You got 26 test-drive requests, 7 more than in");
  // Its button opens nothing here, so it is off and says why; nothing else in the preview looks like a control.
  const off = email.getByRole("button", { name: /^Open the .+ report$/ });
  await expect(off).toBeDisabled();
  await expect(off).toHaveAccessibleDescription(/^Off in this preview\./);
  await expect(email.locator("a, button, input, [tabindex]")).toHaveCount(1);

  await main(page).getByRole("button", { name: "Write the note" }).click();
  const note = page.getByRole("dialog", { name: "Our note on this month" });
  await note.getByRole("textbox").fill("x".repeat(601));
  await note.getByRole("button", { name: "Save the note" }).click();
  await expect(note).toContainText("At most 600 characters.");
  expect(await asked("/rpc/admin_save_client_report")).toBe(0);
  await note.getByRole("textbox").fill("The offer brought your busiest days.");
  await note.getByRole("button", { name: "Save the note" }).click();
  await expect(page.getByText("The note is saved.")).toBeVisible();
  await expect(main(page)).toContainText("The offer brought your busiest days.");

  await main(page).getByRole("button", { name: "Send", exact: true }).click();
  const sure = page.getByRole("alertdialog");
  await expect(sure.getByRole("combobox")).toHaveValue("marketing@fixture-motors.test");
  await sure.getByRole("combobox").selectOption("billing@fixture-motors.test");
  await sure.getByRole("button", { name: "Send it" }).click();
  await expect(page.getByText("Sent to billing@fixture-motors.test.")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Change the note" })).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Send it again" })).toBeVisible();
  const emails = (await control("reports")) as { to: string; lines: string[] }[];
  expect(emails).toHaveLength(1);
  expect(emails[0]?.to).toBe("billing@fixture-motors.test");
  // What went is what the page showed.
  for (const line of emails[0]?.lines ?? []) await expect(email).toContainText(line);
  // Sent, the link is in that email alone: still off here.
  await expect(off).toBeDisabled();

  // Somebody with the link and no session.
  const visitor = await browser.newContext();
  const theirs = await visitor.newPage();
  const answer = await theirs.goto(new URL(LINK, page.url()).toString());
  expect(answer?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(answer?.headers()["cache-control"]).toContain("no-store");
  await expect(theirs.getByRole("heading", { level: 1 })).toContainText("1,284 visits");
  await expect(theirs.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(theirs.getByText("The offer brought your busiest days.")).toBeVisible();
  await expect(theirs.getByRole("navigation")).toHaveCount(0);
  await expect(theirs.getByRole("button")).toHaveCount(0);
  for (const wrong of [LINK.slice(0, -1), LINK.replace("ab", "cd"), "/report"]) {
    await theirs.goto(new URL(wrong, page.url()).toString());
    await expect(theirs.getByRole("heading", { level: 1 })).toHaveText(
      "This link doesn't open a report",
    );
  }
  await visitor.close();
});

test("an email that didn't go leaves a draft; one that never started too", async ({ page }) => {
  await open(page, report(CLIENT_IDS.yearly));
  for (const [server, words] of [
    ["failed", "The email service refused it"],
    ["no_email", "Email isn't set up"],
    ["none", "didn't take it"],
  ] as const) {
    await control("reports", { server });
    const sure = await send(page);
    await expect(sure.getByRole("alert")).toContainText(words);
    await sure.getByRole("button", { name: "Cancel" }).click();
    await expect(main(page).getByRole("button", { name: "Send", exact: true })).toBeVisible();
  }
});

test("an email nobody can confirm waits for a person, and isn't sent again", async ({ page }) => {
  await control("reports", { server: "unknown" });
  await open(page, report(CLIENT_IDS.yearly));
  const sure = await send(page);
  await expect(sure.getByRole("alert")).toContainText("Don't send it again");
  await sure.getByRole("button", { name: "Close" }).click();
  const email = page.getByRole("region", { name: "The last email" });
  await expect(email).toContainText("Nobody can confirm");
  await expect(main(page).getByRole("button", { name: /^Send/ })).toHaveCount(0);
  await email.getByRole("button", { name: "It didn't arrive" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "It didn't arrive" }).click();
  await expect(page.getByText("It can be sent again.")).toBeVisible();
  await expect(email).toHaveCount(0);
  expect(await asked("/api/internal/report-send")).toBe(1);

  // Taken, and no answer: it may be on its way.
  await control("reports", { server: "drop" });
  await (await send(page)).getByRole("button", { name: "Close" }).click();
  await expect(email).toContainText("on its way");
  await expect(email.getByRole("button")).toHaveCount(0);
});

test("somebody else's note is never written over", async ({ page }) => {
  await open(page, report(CLIENT_IDS.yearly));
  await main(page).getByRole("button", { name: "Write the note" }).click();
  const note = page.getByRole("dialog");
  await note.getByRole("textbox").fill("Mine.");
  await control("reports", { touch: { client: CLIENT_IDS.yearly, month: FIRST_DAY } });
  for (let press = 0; press < 2; press += 1) {
    await note.getByRole("button", { name: "Save the note" }).click();
    await expect(note.getByRole("alert")).toContainText("Somebody else changed this first");
    await expect(note.getByRole("textbox")).toHaveValue("Mine.");
  }
  await note.getByRole("button", { name: "Cancel" }).click();
  await expect(main(page)).toContainText("Somebody else wrote this.");
});

test("a month that isn't over, a client without an address, and a role that only reads", async ({
  page,
}) => {
  await open(page, report(CLIENT_IDS.yearly, THIS));
  await expect(main(page)).toContainText("isn't over yet");
  await expect(main(page)).not.toContainText("than in");
  await expect(main(page).getByRole("button", { name: /^Send/ })).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Write the note" })).toBeVisible();

  await page.goto(report(CLIENT_IDS.openTrial));
  await expect(main(page)).toContainText("we have no email address for this client");
  await expect(main(page).getByRole("button", { name: /^Send/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^Your team made 212 pictures/ })).toBeVisible();

  await page.goto(report(CLIENT_IDS.late));
  await expect(page.getByRole("heading", { name: /^A quiet .*: 37 visits/ })).toBeVisible();

  // Sales change clients, not reports.
  for (const role of ["finance", "sales"]) {
    await open(page, report(CLIENT_IDS.yearly), staffEmail(role));
    await expect(page.getByRole("heading", { name: /^1,284 visits/ })).toBeVisible();
    await expect(main(page)).toContainText("Only the owner and operations can");
    await expect(main(page).getByRole("button", { name: /note|Send/ })).toHaveCount(0);
  }
});

test("off, there is no list, no tab and no page for the client, and nothing is read", async ({
  page,
}) => {
  await control("reports", { enabled: false });
  await open(page, report(CLIENT_IDS.yearly));
  await expect(page.getByRole("heading", { level: 2, name: "Fixture Motors" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Monthly report" })).toHaveCount(0);
  await page.goto("/clients?view=reports");
  await expect(page.getByRole("link", { name: "Monthly reports" })).toHaveCount(0);
  expect((await page.goto(LINK))?.status()).toBe(404);
  expect((await requestLog()).filter((r) => /client_report/.test(r.path))).toEqual([]);
});

test("before its database part, and while it is down, the page says so", async ({ page }) => {
  await control("reports", { mode: "missing" });
  await open(page, "/clients?view=reports");
  await expect(main(page)).toContainText("Monthly reports aren't here yet");
  await control("reports", { mode: "down" });
  await page.goto(report(CLIENT_IDS.yearly));
  await expect(main(page).getByRole("alert")).toContainText("couldn't be loaded");
  await page.goto(LINK);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The report couldn't be loaded");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the pages and each question, ${colorScheme}: fit, 44 px targets, axe finds nothing`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await open(page, report(CLIENT_IDS.yearly));
    await send(page);
    await expect(page.getByText(/^Sent to /)).toBeVisible();
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const [shot, path, press] of [
        ["list", "/clients?view=reports", null],
        ["sent", report(CLIENT_IDS.yearly), null],
        ["quiet", report(CLIENT_IDS.late), null],
        ["ngen", report(CLIENT_IDS.openTrial), null],
        ["note", report(CLIENT_IDS.late), "Write the note"],
        ["send", report(CLIENT_IDS.late), "Send"],
        ["client", LINK, null],
        ["closed", "/report", null],
      ] as const) {
        await page.goto(path);
        if (press) await main(page).getByRole("button", { name: press, exact: true }).click();
        else await expect(page.getByRole("heading").first()).toBeVisible();
        await proof(page, `client-report-${shot}-${colorScheme}-${width}`);
        const wide = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect.soft(wide, `${shot} ${width} overflows`).toBeLessThanOrEqual(0);
        const small = await page
          .locator("main :is(a, button, select, summary), [role$=dialog] :is(button, select)")
          .evaluateAll((all) =>
            all
              .map((el) => [el.textContent?.trim(), el.getBoundingClientRect()] as const)
              .filter(([, box]) => box.width > 0 && (box.height < 43.5 || box.width < 43.5))
              .map(([name]) => name),
          );
        expect.soft(small, `${shot} ${width} targets`).toEqual([]);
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
