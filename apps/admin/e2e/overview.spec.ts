// A6's Overview in a real browser, against the built admin and the contract fake: the list for each
// role, an owner looking at another's, the figures and the market, the kill path, a refresh, the failure
// and empty states, the layout at 390, 768 and 1440 px, and axe in both themes. Fixture figures only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { legacyLeads } from "./fake-stack/legacy-leads.mjs";
import { newLeads } from "./fake-stack/new-leads.mjs";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [OPS, OWNER, SALES] = [staffEmail("ops"), staffEmail("superadmin"), staffEmail("sales")];
const region = (page: Page, name: string) => page.getByRole("region", { name });
const list = (page: Page) => region(page, "Your list");
const figures = (page: Page) => region(page, "Summary");
const terms = (page: Page) => figures(page).getByRole("term");
const alerts = (page: Page) => region(page, "Alerts");
const changed = (page: Page) => region(page, "What changed");
/** The menu's own question (admin_role_matrix) is every page's. */
const calls = async () =>
  (await requestLog()).filter((r) => /\/rpc\/admin_(?!role_matrix$)/.test(r.path));
const WAITING = [...newLeads(), ...legacyLeads()].filter((l) => l.status === "new").length;
const inList = (page: Page, title: string) => list(page).getByRole("link", { name: title });

test.beforeEach(async () => {
  await control("reset");
  await control("overview", { enabled: true });
  for (const page of ["leads-flag", "analytics", "clients", "changes-flag"])
    await control(page, { enabled: true });
  await control("cars", { enabled: true, mode: "figures" });
});

test("operations: what needs doing, each line on to its page, then the figures", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await expectShell(page, "Fixture ops, Operations");
  await expect(page.getByText(/^\d things need you today$/)).toBeVisible();
  await expect(inList(page, "Leads waiting for a first call")).toContainText(String(WAITING));
  await expect(inList(page, "Leads waiting for a first call")).toContainText("The longest: ");
  await expect(inList(page, "Trials with no end date")).toContainText("Open Trial Cars");
  await expect(terms(page)).toHaveText([
    "People who used a configurator",
    "Configurators working",
    "New leads",
    "Alerts",
  ]);
  await expect(region(page, "Most used cars, 30 days").getByRole("listitem")).toHaveCount(6);
  await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
  await expect(changed(page).getByText("Deleted a brand")).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveCount(0);
  // Whoever is waiting is not named here.
  expect(await page.content()).not.toMatch(/Fixture (Person|Lead) \d/);

  // Each opens the page with only what it counted.
  const trials = inList(page, "Trials with no end date");
  await expect(trials).toHaveAttribute("href", "/clients?show=open-trial");
  await expect(trials).toContainText("2");
  await trials.click();
  await expect(page.getByText("Only trials with no end date.")).toBeVisible();
  await expect(region(page, "Clients").getByRole("table").getByRole("row")).toHaveCount(3);
  await page.goBack();
  await inList(page, "Leads waiting for a first call").click();
  await expect(page).toHaveURL(/\/leads\?status=new$/);
  await expect(page.getByText(`Showing 1–${WAITING} of ${WAITING}`)).toBeVisible();
});

test("the figures and the list follow the market, and are read again only when asked", async ({
  page,
}) => {
  await signInFully(page, OPS);
  const used = figures(page).locator("dl").first().getByRole("definition").first();
  await expect(used).toHaveText(/^[\d,]+$/);
  const every = await used.textContent();
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByText(/^Only what is in QY/)).toBeVisible();
  await expect(used).not.toHaveText(every ?? "");
  await expect(region(page, "Most used cars, 30 days")).not.toContainText("Alpha One");

  const before = (await calls()).length;
  await control("new-leads", { mode: "empty" });
  await control("legacy-leads", { mode: "empty" });
  await page.waitForTimeout(1500);
  expect((await calls()).length).toBe(before);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(inList(page, "Leads waiting for a first call")).toHaveCount(0);
  expect((await calls()).length).toBeGreaterThan(before);
});

test("an owner sees the page as another role; nobody else can", async ({ page }) => {
  await signInFully(page, OWNER);
  await expect(inList(page, "Trials with no end date")).toBeVisible();
  await page.getByRole("combobox", { name: "See this page as" }).selectOption("Sales");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/as=sales/);
  const theirs = region(page, "The list for Sales");
  await expect(theirs.getByRole("link", { name: "Leads waiting" })).toBeVisible();
  await expect(theirs.getByRole("link", { name: "Trials with no end date" })).toHaveCount(0);
  // The list only: the page is still the owner's.
  await expect(terms(page)).toHaveCount(4);

  await page.context().clearCookies();
  await signInFully(page, staffEmail("finance"));
  await page.goto("/?as=superadmin");
  await expect(inList(page, "Trials with no end date")).toBeVisible();
  await expect(page.getByText(/Leads waiting/)).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
});

test("tech: unprotected pictures and websites to check, each opening only those", async ({
  page,
}) => {
  await control("cars", { mode: "normal" });
  await control("live", { distribution: true, protection: true });
  await signInFully(page, staffEmail("tech"));
  const pictures = inList(page, "Cars with unprotected pictures");
  await expect(pictures).toContainText("2");
  await expect(pictures).toHaveAttribute("href", "/catalogue?need=unprotected");
  await expect(inList(page, "Website to check")).toContainText("news.stranger");
  await inList(page, "Website to check").click();
  await expect(page).toHaveURL(/\/distribution\?show=new$/);
  await control("live", { mode: "down" });
  await page.goBack();
  await page.reload();
  await expect(list(page).getByRole("status")).toContainText("Protection, Where it's shown.");
});

test("marketing: brochures to finish, counted as their page counts them, in the chosen market", async ({
  page,
}) => {
  await control("cars", { mode: "normal" });
  await signInFully(page, staffEmail("marketing"));
  // Its page is switched off: no line, and nothing asked.
  await expect(list(page)).toBeVisible();
  await expect(inList(page, "to finish")).toHaveCount(0);
  expect((await calls()).filter((r) => r.path.endsWith("/admin_brochures"))).toEqual([]);

  await control("brochures", { enabled: true });
  await page.reload();
  await expect(inList(page, "Brochures to finish")).toContainText("2");
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(inList(page, "Brochure to finish")).toContainText("Lumora Vela 3, QY");
  await inList(page, "Brochure to finish").click();
  await expect(page).toHaveURL(/\/brochures\?state=work$/);
  await expect(page.getByRole("combobox", { name: "State" })).toHaveValue("work");
  await expect(page.getByRole("row")).toHaveCount(2);

  await control("brochures", { mode: "down" });
  await page.goBack();
  await page.reload();
  await expect(list(page).getByRole("status")).toContainText("not on the list: Brochures.");
});

test("finance: invoices in draft or late, how many and never how much, as their page lists them", async ({
  page,
}) => {
  await signInFully(page, staffEmail("finance"));
  await expect(inList(page, "Trials with no end date")).toBeVisible();
  // Its page is switched off: no line, and nothing asked.
  await expect(inList(page, "Invoices in draft or late")).toHaveCount(0);
  expect((await calls()).filter((r) => r.path.endsWith("/admin_invoices"))).toEqual([]);

  await control("finance", { enabled: true });
  await page.reload();
  const line = inList(page, "Invoices in draft or late");
  await expect(line).toContainText(/\d+ in draft, \d+ late, in every market/);
  await expect(line).not.toContainText(/\$|EGP/);
  const count = Number(/\d+/.exec((await line.textContent()) ?? "")?.[0]);
  await line.click();
  await expect(page).toHaveURL(/\/finance\?invoices=todo#invoices$/);
  await expect(region(page, "Invoices").getByRole("row")).toHaveCount(count + 1);

  await control("finance", { mode: "down" });
  await page.goBack();
  await page.reload();
  await expect(list(page).getByRole("status")).toContainText("not on the list: Finance.");
});

test("finance: contracts only, no lead or car asked for, and why the market can't be followed", async ({
  page,
}) => {
  await signInFully(page, staffEmail("finance"));
  await expect(inList(page, "Trials with no end date")).toBeVisible();
  await expect(terms(page)).toHaveText(["People who used a configurator"]);
  await expect(page.locator('main a[href^="/catalogue"]')).toHaveCount(0);
  const asked = (await calls()).map((r) => r.path.split("/rpc/")[1]);
  for (const read of [
    "admin_leads",
    "admin_legacy_leads",
    "admin_catalogue_cars",
    "admin_ops_uptime",
  ])
    expect(asked).not.toContain(read);
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: "QY" }).click();
  await expect(page.getByText(/isn't shown to your role yet/)).toBeVisible();
  // Its own read of each car's market is there: the page follows the market, still with no way in.
  await control("analytics", { cars: "normal" });
  await page.reload();
  await expect(page.getByText(/^Only what is in/)).toBeVisible();
  await expect(page.getByText(/isn't shown to your role yet/)).toHaveCount(0);
  await expect(page.getByRole("main").locator('a[href^="/catalogue"]')).toHaveCount(0);
});

test("a role with no list and no figures is told so", async ({ page }) => {
  await signInFully(page, staffEmail("hr"));
  await expect(list(page)).toContainText("There is no list for this role yet.");
  await expect(page.getByText("Your role has no figures on this page.")).toBeVisible();
});

test("a page that is switched off gives no line, no figure and no read", async ({ page }) => {
  await control("leads-flag", { enabled: false });
  await signInFully(page, SALES);
  await expect(list(page).getByRole("listitem").first()).toBeVisible();
  await expect(inList(page, "Leads waiting for a first call")).toHaveCount(0);
  await expect(terms(page)).toHaveText(["People who used a configurator"]);
  expect((await calls()).filter((r) => /leads$/.test(r.path))).toEqual([]);
});

test("what can't be read says so, and a refresh brings it back", async ({ page }) => {
  await control("legacy-leads", { mode: "down" });
  await control("clients", { mode: "down" });
  await control("analytics", { mode: "down" });
  await signInFully(page, SALES);
  await expect(list(page).getByRole("status")).toContainText("not on the list: Leads, Clients.");
  await expect(figures(page).getByText("Couldn't be loaded")).toHaveCount(2);
  await proof(page, "overview-1280-failed");
  for (const source of ["legacy-leads", "clients", "analytics"])
    await control(source, { mode: source === "legacy-leads" ? "ok" : "normal" });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(inList(page, "Leads waiting for a first call")).toBeVisible();
  await expect(page.getByText(/Couldn't be/)).toHaveCount(0);
});

test("alerts and changes follow the role: words withheld stay out of the response", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await expect(alerts(page).getByText("AWS spend has passed 80%")).toBeVisible();
  await expect(changed(page)).toBeVisible();
  await expect(alerts(page).getByRole("link", { name: "Fixture One M1" })).toHaveAttribute(
    "href",
    /^\/catalogue\?car=/,
  );
  const html = await page.content();
  for (const secret of ["812.40", "Fixture Old Hand", "Viewer · Leads"])
    expect(html).not.toContain(secret);
  await page.context().clearCookies();
  await signInFully(page, staffEmail("finance"));
  await expect(changed(page)).toBeVisible();
  await expect(alerts(page)).toHaveCount(0);
  await page.context().clearCookies();
  await signInFully(page, OWNER);
  await expect(alerts(page).getByText("USD 812.40")).toBeVisible();
  await expect(changed(page).getByText("Fixture Old Hand")).toBeVisible();
});

test("the alerts and changes load, fail and are missing on their own", async ({ page }) => {
  await control("overview", { sections: "down" });
  await signInFully(page, OPS);
  await expect(terms(page)).toHaveCount(4);
  await expect(alerts(page).getByText("Alerts couldn't be loaded.")).toBeVisible();
  await expect(changed(page).getByText("The latest changes couldn't be loaded.")).toBeVisible();
  await control("overview", { sections: "empty" });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(alerts(page).getByText("No alerts.")).toBeVisible();
  await expect(figures(page).getByText("Nothing is down")).toBeVisible();
  await control("overview", { sections: "missing" });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(alerts(page)).toHaveCount(0);
  await expect(changed(page)).toHaveCount(0);
  await expect(terms(page)).toHaveCount(3);
  await control("overview", { sections: "slow" });
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("Loading alerts and changes…")).toBeVisible();
  await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
});

test("the kill path: admin_overview off, the home is the shell with its one line", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await expect(terms(page)).toHaveCount(4);
  await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
  await control("overview", { enabled: false });
  const before = (await calls()).length;
  await page.reload();
  await expectShell(page, "Fixture ops, Operations");
  await expect(page.getByText("Overview arrives in A6.")).toBeVisible();
  await expect(figures(page)).toHaveCount(0);
  expect((await calls()).length).toBe(before);
});

for (const [width, height, columns] of [
  [390, 844, 1],
  [768, 1024, 3],
  [1440, 900, 4],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("the cards fit, targets are 44 px, axe finds nothing, nothing moves", async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, staffEmail("superadmin"));
        await expect(terms(page)).toHaveCount(4);
        await expect(list(page).getByRole("link").first()).toBeVisible();
        await expect(alerts(page).getByRole("listitem")).toHaveCount(4);
        const cards = await figures(page)
          .locator("dl")
          .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)));
        expect(new Set(cards).size).toBe(columns);
        const layout = await page.evaluate(() => ({
          overflows: document.documentElement.scrollWidth > window.innerWidth,
          // A name drawn for the phone isn't drawn on a desktop, and the other way round.
          small: [...document.querySelectorAll("main button, main a, main select")].flatMap(
            (el) => {
              const box = el.getBoundingClientRect();
              const shown = box.width > 0 && box.height > 0;
              return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            },
          ),
          moving: document.getAnimations().length,
        }));
        expect(layout).toEqual({ overflows: false, small: [], moving: 0 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => v.id)).toEqual([]);
        await proof(page, `overview-${width}-${colorScheme}`);
      });
    });
  }
}
