// N-Gen's figures (A19b) in a real browser, against the built admin and the contract fake: the Analytics
// tab, a client's own page and the Overview's two lines; who is sent an amount or a name; the market; the
// kill path, every state, and the layout with axe at 390, 768 and 1440 px in both themes. Made-up work only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FIGURE_CAR_ID } from "./fake-stack/catalogue.mjs";
import { CLIENT_IDS } from "./fake-stack/clients.mjs";
import { NGEN_PEOPLE } from "./fake-stack/ngen.mjs";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const [OWNER, OPS, TECH] = [staffEmail("superadmin"), staffEmail("ops"), staffEmail("tech")];
const TAB = "/analytics?tab=ngen";
const STUDIO = `/clients?client=${CLIENT_IDS.yearly}&tab=studio`;
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const figure = (page: Page, name: string) =>
  region(page, "N-Gen in the period").locator("dl").filter({ hasText: name });
const row = (page: Page, table: string, name: string) =>
  region(page, table).getByRole("table").getByRole("row").filter({ hasText: name });
const asked = async () =>
  (await requestLog()).filter((r) => r.path.endsWith("/admin_ngen_analytics")).length;
async function market(page: Page, code: string) {
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name: code }).click();
  await expect(page.getByRole("button", { name: `Market: ${code}` })).toBeVisible();
}

test.beforeEach(async () => {
  await control("reset");
  for (const page of ["analytics", "ngen", "clients"]) await control(page, { enabled: true });
  await control("cars", { enabled: true, mode: "figures" });
});

test("owner: tokens, money, pictures and problems, each on to its car and client", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/analytics");
  await page
    .getByRole("navigation", { name: "Analytics parts" })
    .getByRole("link", { name: "N-Gen" })
    .click();
  await expect(figure(page, "Tokens used")).toContainText("432");
  await expect(figure(page, "Pictures made")).toContainText("18");
  await expect(figure(page, "People")).toContainText("2");
  await expect(figure(page, "Didn't finish")).toContainText("10% of 20 requests");
  await expect(figure(page, "AI cost")).toContainText("$3.12");
  await expect(figure(page, "Token value")).toContainText("$10.80");
  await expect(figure(page, "Token value")).toContainText("at $0.025 a token");
  await expect(figure(page, "Margin")).toContainText("71%");
  await expect(region(page, "Where the AI cost goes")).toContainText("Planning the scene");

  // Whose tokens end first is first.
  const table = "Tokens by client";
  const rows = region(page, table).getByRole("table").getByRole("row");
  await expect(rows.nth(1)).toContainText("Open Trial Cars");
  await expect(rows.nth(1)).toContainText("50 a day this week");
  await expect(rows.nth(2)).toContainText("Enough until they renew");
  await expect(rows.nth(2)).toContainText("margin");
  await expect(rows).toHaveCount(3);
  await expect(row(page, table, "Fixture Motors").getByRole("link")).toHaveAttribute(
    "href",
    `/clients?client=${CLIENT_IDS.yearly}`,
  );
  await expect(
    region(page, "By car").getByRole("link", { name: "FXA QX Alpha One" }),
  ).toHaveAttribute("href", `/catalogue?car=${FIGURE_CAR_ID}`);
  await expect(region(page, "By car").getByRole("link", { name: "Some Other Car" })).toHaveCount(0);
  await expect(row(page, "What didn't finish", "Generate")).toContainText(
    "The AI service was busy",
  );

  // One client, over other days.
  await page.getByRole("combobox", { name: "Client" }).selectOption("Fixture Motors");
  await page.getByRole("combobox", { name: "Period" }).selectOption("Last 90 days");
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page).toHaveURL(/days=90/);
  await expect(figure(page, "Pictures made")).toContainText("24");
  await expect(rows).toHaveCount(2);
});

test("our own work is apart, and shown when asked for", async ({ page }) => {
  await signInFully(page, OWNER);
  await page.goto(TAB);
  await expect(page.getByText("Our own work isn't in these figures.")).toBeVisible();
  await expect(page.getByText("Fixture Colleague")).toHaveCount(0);
  await page.getByRole("link", { name: "See our own work" }).click();
  await expect(page.getByText("This is our own work, not a client's.")).toBeVisible();
  await expect(figure(page, "Pictures made")).toContainText("50");
});

test("no amount reaches operations, and no name reaches tech, in the response either", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await page.goto(TAB);
  await expect(figure(page, "Tokens used")).toContainText("432");
  await expect(page.getByRole("main")).not.toContainText(/AI cost|Margin|Token value|\$/);
  expect(await page.content()).not.toMatch(/plan_usd|token_usd|3\.12|10\.80/);

  await page.context().clearCookies();
  await signInFully(page, TECH);
  await page.goto(TAB);
  await expect(figure(page, "Pictures made")).toContainText("18");
  await expect(page.getByText(/your role can't read clients/)).toBeVisible();
  await expect(region(page, "Tokens by client")).toHaveCount(0);
  await expect(region(page, "By person")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Client" })).toHaveCount(0);
  const theirs = await page.content();
  for (const name of [...Object.values(NGEN_PEOPLE), "Fixture Motors", "Open Trial Cars"])
    expect(theirs).not.toContain(name);
});

test("the market: by the car, then the client; what nobody knows stays and is said", async ({
  page,
}) => {
  await signInFully(page, OPS);
  await page.goto(TAB);
  await expect(figure(page, "Pictures made")).toContainText("18");
  await market(page, "QY");
  await expect(page.getByText(/^Only QY: by the car's market/)).toBeVisible();
  await expect(page.getByText(/5 pictures have no known market/)).toBeVisible();
  await expect(figure(page, "Pictures made")).toContainText("8");
  await expect(row(page, "Tokens by client", "Open Trial Cars")).toContainText("Market not known");

  await page.context().clearCookies();
  await signInFully(page, staffEmail("finance"));
  await page.goto(TAB);
  await expect(figure(page, "Pictures made")).toContainText("18");
  await market(page, "QY");
  // Without the figures' own read of the markets, finance is told so and sees everything.
  await expect(page.getByText(/isn't shown to your role yet/)).toBeVisible();
  await expect(figure(page, "Pictures made")).toContainText("18");
  await control("analytics", { cars: "normal" });
  await page.reload();
  // Finance can't open the Catalogue, and follows the market all the same; its cars aren't links.
  await expect(page.getByText(/^Only QY: by the car's market/)).toBeVisible();
  await expect(figure(page, "Pictures made")).toContainText("8");
  await expect(figure(page, "Margin")).toBeVisible();
  await expect(page.locator('main a[href^="/catalogue"]')).toHaveCount(0);
});

test("a car that one configurator sells in two markets is named with both, and in no market's totals", async ({
  page,
}) => {
  await control("cars", { mode: "figures-shared" });
  await signInFully(page, OPS);
  await page.goto(TAB);
  await expect(figure(page, "Pictures made")).toContainText("18");
  await expect(page.getByText(/^Not in these totals/)).toHaveCount(0);
  await market(page, "QY");
  await expect(
    page.getByText(/^Not in these totals: \d+ pictures.* N-Gen doesn't say which market/),
  ).toBeVisible();
  await expect(figure(page, "Pictures made")).toContainText("8");
  await expect(
    region(page, "By car").getByRole("listitem").filter({ hasText: "Alpha One" }),
  ).toContainText("QX and QY");
  await proof(page, "shared-ngen-qy");
});

test("a client's AI Studio tab has its own, and asks for that client only", async ({ page }) => {
  await signInFully(page, OPS);
  await page.goto(STUDIO);
  await expect(page.getByRole("heading", { name: "N-Gen, last 30 days" })).toBeVisible();
  await expect(page.getByText("Enough until they renew")).toBeVisible();
  await expect(figure(page, "Pictures made")).toContainText("13");
  await expect(page.getByText("Open Trial Cars")).toHaveCount(0);
  await page.getByRole("link", { name: "See all of it in Analytics" }).click();
  await expect(page).toHaveURL(new RegExp(`tab=ngen&client=${CLIENT_IDS.yearly}`));
  await expect(figure(page, "Pictures made")).toContainText("13");
});

test("the Overview: whose tokens end soon, and many that didn't finish", async ({ page }) => {
  await control("overview", { enabled: true });
  await signInFully(page, OPS);
  const list = region(page, "Your list");
  const tokens = list.getByRole("link", { name: /tokens run out within 14 days/ });
  await expect(tokens).toContainText("First: Open Trial Cars. About ");
  await expect(tokens).toHaveAttribute("href", `${TAB}&client=${CLIENT_IDS.openTrial}`);
  await expect(list.getByText(/in N-Gen didn't finish/)).toHaveCount(0);
  await control("ngen", { mode: "busy" });
  await page.getByRole("button", { name: "Refresh" }).click();
  const undone = list.getByRole("link", { name: /Requests in N-Gen didn't finish/ });
  await expect(undone).toContainText("Most often: It took too long");
  await undone.click();
  await expect(page).toHaveURL(/tab=ngen&days=7$/);
  await expect(region(page, "Why it didn't finish")).toContainText("It took too long");
});

test("the kill path: off, no tab, nothing on a client or the Overview, and no read", async ({
  page,
}) => {
  await control("ngen", { enabled: false });
  await control("overview", { enabled: true });
  await signInFully(page, OWNER);
  await expect(region(page, "Your list")).toBeVisible();
  await expect(page.getByText(/tokens run out/)).toHaveCount(0);
  await page.goto(TAB);
  await expect(region(page, "Most used models")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Analytics parts" })).toHaveCount(0);
  await page.goto(STUDIO);
  await expect(region(page, "Seats")).toBeVisible();
  await expect(page.getByText("N-Gen, last 30 days")).toHaveCount(0);
  expect(await asked()).toBe(0);
});

test("not there yet, failed, nothing made and loading each say so", async ({ page }) => {
  await signInFully(page, OPS);
  for (const [mode, words] of [
    ["missing", /aren't available here yet/],
    ["none", /aren't available here yet/],
    ["down", /couldn't be loaded/],
  ] as const) {
    await control("ngen", { mode });
    for (const path of [TAB, STUDIO]) {
      await page.goto(path);
      await expect(page.getByRole("main").getByText(words)).toBeVisible();
    }
  }
  await control("ngen", { mode: "empty" });
  await page.goto(TAB);
  await expect(page.getByText("No pictures in this period.")).toBeVisible();
  await expect(page.getByText("Everything finished in this period.")).toBeVisible();
  await control("ngen", { mode: "slow" });
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("Loading N-Gen's figures…")).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("everything fits, targets are 44 px, axe finds nothing, nothing moves", async ({
        page,
      }) => {
        test.slow();
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await control("ngen", { mode: "busy" });
        await signInFully(page, OWNER);
        for (const [name, path] of [
          ["tab", TAB],
          ["client", STUDIO],
        ] as const) {
          await page.goto(path);
          await expect(region(page, "Why it didn't finish")).toBeVisible();
          await proof(page, `ngen-${name}-${width}-${colorScheme}`);
          await page.getByText("Show as a table").click();
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [
              ...document.querySelectorAll("main button, main a, main summary, main select"),
            ].flatMap((el) => {
              const box = el.getBoundingClientRect();
              const shown = box.width > 0 && box.height > 0;
              return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            }),
            moving: document.getAnimations().length,
          }));
          expect(layout, name).toEqual({ overflows: false, small: [], moving: 0 });
          await page.evaluate(() => window.scrollTo(0, 0));
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect(
            violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
            name,
          ).toEqual([]);
        }
      });
    });
  }
}
