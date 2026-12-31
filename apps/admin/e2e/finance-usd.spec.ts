// One total in US dollars and the profit by client on the Finance page (admin_finance_usd) in a real browser, against
// the built admin and the contract fake: the rate that is used and where it is said, a missing and a failed rate, the
// profit with its shared costs, an advisor, the kill path, and axe with the layout at 390, 768 and 1440 px in both
// themes. Made-up clients and amounts only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const FINANCE = staffEmail("finance");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const figure = (page: Page, name: RegExp) =>
  region(page, "Summary")
    .locator("dl")
    .filter({ has: page.getByRole("term").filter({ hasText: name }) });
const month = (back: number) => {
  const [y = 0, m = 1] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" })
    .format(new Date())
    .split("-")
    .map(Number);
  return new Date(Date.UTC(y, m - 1 - back, 1));
};
const day = (back: number) => month(back).toISOString().slice(0, 10);
const name = (back: number) =>
  month(back).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
/** What the nightly run would have recorded for a client. */
const costFor = (who: keyof typeof CLIENT_IDS, amount: number, currency = "USD") =>
  control("finance", {
    other: {
      name: "admin_save_cost",
      args: {
        p_id: null,
        p_month: day(1),
        p_category: "production",
        p_amount: amount,
        p_currency: currency,
        p_org_id: CLIENT_IDS[who],
        p_note: null,
        p_recurring: false,
      },
    },
  });
const rate = (back: number, now: number, was: number | null = null) =>
  control("finance", {
    other: {
      name: "admin_set_fx_rate",
      args: { p_month: day(back), p_usd_to_egp: now, p_note: null, p_expected_usd_to_egp: was },
    },
  });

test.beforeEach(async () => {
  await control("reset");
  await control("finance", { enabled: true, edit: true, usd: true });
  await control("clients", { enabled: true });
});

test("every total is one amount in dollars, and the page says at which rate", async ({ page }) => {
  await signInFully(page, FINANCE, "/finance");
  await expect(
    page.getByText(
      `This month's pounds are counted at 50.25 to the dollar, the rate of ${name(1)}, because none is typed for ${name(0)} yet.`,
    ),
  ).toBeVisible();
  // 1,154.70 dollars and 1,155.40 pounds.
  await expect(figure(page, /^Clients owe/)).toContainText("$1,178");
  await page.getByRole("button", { name: "About clients owe" }).focus();
  await expect(page.getByRole("tooltip")).toContainText(/\$1,155 \+ EGP\s1,155/);
  await expect(figure(page, /^Revenue a month/)).toContainText("$962");
  await expect(region(page, "What needs doing")).toContainText("$400.69. Longest");
  const revenue = region(page, "Invoiced, month by month");
  // One month has pounds and no rate, so the bars stay in two currencies and say why.
  await expect(revenue).toContainText("In Egyptian pounds");
  await expect(revenue).toContainText(`No rate is typed for ${name(2)}, or earlier`);
  await expect(region(page, "What it costs to run").getByRole("rowheader").last()).toContainText(
    "$97.70",
  );
  // The lists keep each invoice as it was made out.
  await expect(
    region(page, "Invoices").getByRole("row").filter({ hasText: "NM-2026-0005" }),
  ).toContainText(/EGP\s577\.70/);

  await rate(2, 48);
  await rate(0, 51);
  await page.reload();
  await expect(page.getByText(`the rate typed for ${name(0)}.`)).toBeVisible();
  await expect(revenue).not.toContainText("No rate is typed");
  await expect(revenue).not.toContainText("In Egyptian pounds");
  await expect(revenue.getByText("Last 12 months").locator("..")).not.toContainText("EGP");
});

test("each client's profit has only its own costs taken off", async ({ page }) => {
  await rate(8, 48);
  await costFor("yearly", 100);
  await costFor("late", 502.5, "EGP");
  await costFor("ours", 40);
  await signInFully(page, FINANCE, "/finance");
  const profit = region(page, "Profit by client");
  const row = (client: string) => profit.getByRole("row").filter({ hasText: client });
  await expect(row("Fixture Motors").getByRole("cell").nth(1)).toHaveText("$100");
  await expect(row("Late Cars").getByRole("cell").nth(1)).toHaveText("$10");
  // Nobody recorded a cost for this one, which isn't a cost of 0.
  await expect(row("Gone Cars")).toContainText("None recorded");
  await expect(row("Gone Cars")).toContainText("Up to $277.70");
  await expect(profit).toContainText("not split between the clients");
  await expect(profit).toContainText(`Costs are recorded from ${name(2)}.`);
  await expect(profit.getByText("Our own N-Gen use").locator("../..")).toContainText("-$40");
  await expect(row("Fixture Motors").getByRole("link")).toHaveAttribute(
    "href",
    `/clients?client=${CLIENT_IDS.yearly}`,
  );
  await profit.getByText("What is in the shared costs").click();
  await expect(profit).toContainText("Salaries");
});

test("a rate that can't be read is said, and an advisor sees the totals without the forms", async ({
  page,
}) => {
  await signInFully(page, staffEmail("advisor"), "/finance");
  await expect(
    page.getByText("This month's pounds are counted at 50.25 to the dollar"),
  ).toBeVisible();
  await expect(region(page, "Profit by client")).toBeVisible();
  await expect(region(page, "Exchange rates")).toHaveCount(0);
  await expect(region(page, "Typed costs")).toHaveCount(0);
  await control("finance", { mode: "no-rates" });
  await page.reload();
  // At the top, and in each part that has pounds.
  await expect(page.getByText(/^The exchange rates couldn't be loaded, so pounds/)).toHaveCount(4);
  await expect(figure(page, /^Clients owe/)).toContainText(/\$1,155\s*EGP\s1,155/);
  await expect(page.getByText(/No rate is typed|^No rate$/)).toHaveCount(0);
  await control("finance", { mode: "down" });
  await page.reload();
  await expect(region(page, "Profit by client")).toContainText("The profit can't be worked out");
});

test("the totals alone, without the forms' own switch, offer no form", async ({ page }) => {
  await control("finance", { edit: false });
  await signInFully(page, FINANCE, "/finance");
  await expect(region(page, "Profit by client")).toBeVisible();
  await expect(region(page, "Exchange rates")).toHaveCount(0);
});

test("the kill path: switched off, two currencies as before, and no rate is asked for", async ({
  page,
}) => {
  await control("finance", { usd: false, edit: false });
  await signInFully(page, FINANCE, "/finance");
  await expect(page.getByText(/never added together\.$/)).toBeVisible();
  await expect(region(page, "Profit by client")).toHaveCount(0);
  expect((await requestLog()).filter((r) => r.path.endsWith("fx_rates"))).toHaveLength(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`${colorScheme}: everything fits, targets are 44 px, axe finds nothing`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await rate(8, 48);
    await costFor("yearly", 1234.5);
    await costFor("late", 502.5, "EGP");
    await costFor("ours", 40);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await signInFully(page, FINANCE, "/finance");
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(region(page, "Profit by client")).toBeVisible();
      await proof(page, `finance-usd-${width}-${colorScheme}`);
      const layout = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth,
        small: [
          ...document.querySelectorAll("main button, main a, main select, main summary"),
        ].flatMap((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
        }),
        // A table wider than its panel would be cut off.
        cut: [...document.querySelectorAll("main section table")].flatMap((t) =>
          t.scrollWidth > (t.closest("section")?.clientWidth ?? 0) + 1
            ? [t.querySelector("caption")?.textContent]
            : [],
        ),
      }));
      expect.soft(layout, String(width)).toEqual({ overflows: false, small: [], cut: [] });
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect
        .soft(
          violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`),
          String(width),
        )
        .toEqual([]);
    }
  });
}
