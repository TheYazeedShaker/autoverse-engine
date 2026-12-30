// Where it's shown (A17), and the Catalogue's protection of pictures (A19), view only, in a real browser against the built admin and
// the contract fake: the figures, the market, what each role is shown, the kill paths, every state, and the
// layout with axe at 390, 768 and 1440 px in both themes. Made-up cars and websites only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const VELA = "ca400000-0000-4000-8000-000000000002";
const SERVER = "https://configurator.example.test";
const main = (page: Page) => page.getByRole("main");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const row = (page: Page, table: string, name: string) =>
  region(page, table).getByRole("row").filter({ hasText: name });
const figure = (page: Page, name: string) =>
  region(page, "Summary").locator("dl").filter({ hasText: name });
const filter = (page: Page) => main(page).getByRole("button", { name: /Not protected$/ });
const card = (page: Page, name: string) =>
  main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
const side = (page: Page, market: string) =>
  region(page, "Protection").getByRole("listitem").filter({ hasText: market });
const calls = async (part: string) =>
  (await requestLog()).filter((r) => r.path.includes(part)).length;

async function chooseMarket(page: Page, name: string) {
  await page.getByRole("button", { name: /^Market: / }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("button", { name: `Market: ${name}` })).toBeVisible();
  // The button says it at once; the page says it only when the choice is saved.
  await expect(page.getByRole("main")).toHaveAttribute("data-market", name);
}

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true });
  await control("live", { distribution: true, protection: true });
});

test("where it's shown: the figures, what to check, and each website", async ({ page }) => {
  await signInFully(page, OWNER, "/distribution");
  await expectShell(page, "Fixture superadmin, Owner", "Where it's shown");
  // Our own website isn't one of the websites showing our cars.
  await expect(figure(page, "Websites showing our cars")).toContainText("5");
  await expect(figure(page, "Opens on them")).toContainText("5,032");
  await expect(figure(page, "On no list")).toContainText("1");
  await expect(figure(page, "Blocked websites")).toContainText("2");
  await expect(region(page, "Check these").getByRole("listitem")).toHaveText([
    /1website on no list shows our cars/,
    /343tries from websites we couldn't name Since 5 Dec 2026\./,
    /474tries from www\.copycat\.example\.test, stopped Last one 29 Dec 2026, for the Lumora Vela 3\./,
    /1try from passing\.example\.test, stopped/,
  ]);
  const table = "Websites showing our cars";
  await expect(row(page, table, "lumora.example.test").first()).toContainText("4,000");
  await expect(row(page, table, "www.copycat")).toContainText("Blocked");
  await expect(row(page, table, "www.kestrane").getByRole("link")).toHaveAttribute(
    "href",
    "/catalogue?brand=kestrane",
  );
  await expect(main(page).getByText("270 opens came directly")).toBeVisible();
  const lists = "Allowed, blocked and turned away";
  await expect(row(page, lists, "passing.example.test")).toContainText("Turned away");
  await expect(row(page, lists, "worse.example.test")).toContainText("Blocked");
  await expect(
    page.getByRole("link", { name: /^Allow or block\. Opens the current/ }),
  ).toHaveAttribute("href", `${SERVER}/admin/embeds`);

  await region(page, "Check these")
    .getByRole("link", { name: /on no list/ })
    .click();
  await expect(page).toHaveURL(/show=new$/);
  await expect(region(page, table).getByRole("row")).toHaveCount(2);
  await expect(row(page, table, "news.stranger")).toBeVisible();
});

test("where it's shown, by car: each market's websites, and one car", async ({ page }) => {
  await signInFully(page, OWNER, "/distribution");
  await page.goto("/distribution?view=cars");
  const table = "Where each car is shown";
  await expect(row(page, table, "Vela 3")).toHaveCount(2);
  await expect(row(page, table, "Orin Hybrid")).toContainText("No website in the last 30 days");
  await row(page, table, "Vela 3")
    .getByRole("link", { name: /^and 1 more/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`car=${VELA}$`));
  await expect(row(page, table, "Lumora").first()).toContainText("studio.example.test");
  await expect(row(page, table, "K 9")).toHaveCount(0);
  await page.getByRole("link", { name: "Show every car" }).click();
  await expect(row(page, table, "K 9")).toBeVisible();
});

test("one market: only its own figures, and no count of what isn't kept by market", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/distribution");
  await chooseMarket(page, "QY");
  await expect(figure(page, "Websites showing our cars")).toContainText("1");
  await expect(figure(page, "Opens on them")).toContainText("60");
  await expect(figure(page, "Blocked websites")).toHaveCount(0);
  await expect(region(page, "Check these")).toContainText("Nothing to check.");
  await expect(region(page, "Allowed, blocked and turned away")).toHaveCount(0);
  await expect(main(page).getByText(/are for all markets together/)).toBeVisible();
  await proof(page, "where-market");

  await page.goto("/catalogue?need=unprotected");
  await expect(filter(page)).toContainText("1");
  await expect(main(page).getByText("1 of 1 car · not protected")).toBeVisible();
});

test("protection in the Catalogue: the filter, the marks, a brand and a car, never a key", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await expect(page.getByRole("link", { name: "Protection", exact: true })).toHaveCount(0);
  await page.goto("/protection");
  await expect(page).toHaveURL(/\/catalogue\?need=unprotected$/);
  await expect(filter(page)).toContainText("2");
  await expect(filter(page)).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, "Vela 3")).toContainText("QY pictures not protected");
  await expect(card(page, "Orin Hybrid")).toContainText("Pictures not protected");
  await expect(card(page, "K 9")).toHaveCount(0);

  await page.goto("/catalogue?brand=lumora");
  await expect(figure(page, "Pictures protected")).toContainText("1 of 3");
  await expect(main(page).getByRole("row").filter({ hasText: "Vela 3" })).toContainText(
    "QY pictures not",
  );
  await expect(
    region(page, "What still needs work").getByRole("link", { name: /that aren't protected/ }),
  ).toHaveAttribute("href", "/catalogue?need=unprotected&q=Lumora");
  await expect(region(page, "Go to").getByRole("link", { name: /^Protection/ })).toHaveCount(0);

  await page.goto(`/catalogue?car=${VELA}`);
  const [qx, qy] = [side(page, "QX"), side(page, "QY")];
  await expect(qx).toContainText("Some pictures need another try");
  await expect(qx).toContainText("29 Nov 2026");
  await expect(qx).toContainText("30 Nov 2026");
  await expect(qy).toContainText("Not protected");
  await expect(qy).toContainText("The last try failed");
  await expect(page.getByRole("link", { name: /^Protect a car\./ })).toHaveAttribute(
    "href",
    `${SERVER}/admin/protection`,
  );
});

test("roles: who may change it gets the way there; who may not open it is refused", async ({
  page,
}) => {
  await signInFully(page, staffEmail("sales"), "/distribution");
  await expect(figure(page, "Opens on them")).toBeVisible();
  await expect(page.getByRole("link", { name: /current admin/ })).toHaveCount(0);
  await page.goto("/protection");
  await expect(page).toHaveURL(/\/no-access$/);
  // The Catalogue is open to sales; what it says of protection isn't, and isn't asked for.
  const before = await calls("part=protection");
  await page.goto("/catalogue?need=unprotected");
  await expect(card(page, "K 9")).toBeVisible();
  await expect(filter(page)).toHaveCount(0);
  await page.goto(`/catalogue?car=${VELA}`);
  await expect(region(page, "Where this car is")).toBeVisible();
  await expect(region(page, "Protection")).toHaveCount(0);
  expect(await calls("part=protection")).toBe(before);
});

test("operations sees protection but can't change it", async ({ page }) => {
  await signInFully(page, staffEmail("ops"), "/catalogue");
  await page.goto(`/catalogue?car=${VELA}`);
  await expect(side(page, "QY")).toContainText("Not protected");
  await expect(page.getByRole("link", { name: /^Protect a car/ })).toHaveCount(0);
});

test("a role without either page never reaches today's server", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  for (const path of ["/distribution", "/protection"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/no-access$/);
  }
  expect(await calls("/api/internal/")).toBe(0);
});

test("switched off, the page is the shell, the Catalogue says nothing of protection, and nothing is asked", async ({
  page,
}) => {
  await control("live", { distribution: false, protection: false });
  await signInFully(page, OWNER, "/distribution");
  await expect(main(page).getByText("Where it's shown arrives in A17.")).toBeVisible();
  expect(await calls("admin_catalogue_")).toBe(0);
  await page.goto("/protection");
  await expect(card(page, "K 9")).toBeVisible();
  await expect(filter(page)).toHaveCount(0);
  expect(await calls("/api/internal/")).toBe(0);
});

test("with the Catalogue off, cars and brands are words", async ({ page }) => {
  await control("cars", { enabled: false });
  await signInFully(page, OWNER, "/distribution");
  await page.goto("/distribution?view=cars");
  await expect(row(page, "Where each car is shown", "K 9")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "K 9" })).toHaveCount(0);
});

test("today's server down: the opens stay, no state is guessed, and trying again works", async ({
  page,
}) => {
  await control("live", { mode: "down" });
  await signInFully(page, OWNER, "/distribution");
  await expect(main(page).getByRole("alert")).toContainText("couldn't be read just now");
  await expect(figure(page, "Opens on them")).toBeVisible();
  for (const name of ["On no list", "Blocked websites"])
    await expect(figure(page, name)).toHaveCount(0);
  await expect(region(page, "Allowed, blocked and turned away")).toHaveCount(0);
  await proof(page, "where-down");
  await control("live", { mode: "normal" });
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(figure(page, "Blocked websites")).toBeVisible();
});

test("not switched on, just started, empty, loading, and the other reads failing each say so", async ({
  page,
}) => {
  await control("live", { mode: "not-enforced" });
  await signInFully(page, OWNER, "/distribution");
  await expect(main(page).getByText(/^The allowed list isn't switched on/)).toBeVisible();

  await control("live", { mode: "empty" });
  await control("analytics", { mode: "empty" });
  await page.goto("/distribution");
  await expect(
    main(page).getByText("No website is allowed, blocked or turned away yet."),
  ).toBeVisible();

  await control("live", { mode: "normal" });
  await control("analytics", { mode: "down" });
  await page.goto("/distribution");
  await expect(main(page).getByRole("alert")).toContainText("The opens couldn't be loaded");
  await expect(region(page, "Allowed, blocked and turned away")).toBeVisible();
});

test("the server slow, away or just started never holds up the Catalogue, which says not known", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await control("live", { mode: "slow" });
  await page.goto("/catalogue?need=unprotected", { waitUntil: "commit" });
  // The page is there and works while the server is still being asked.
  await expect(main(page).getByText("Checking which cars' pictures are protected…")).toBeVisible();
  await expect(figure(page, "Cars without a price")).toBeVisible();
  await filter(page).click();
  await expect(card(page, "K 9")).toBeVisible();
  await expect(filter(page)).toContainText("…");
  await expect(filter(page)).toContainText("2");

  for (const [mode, why] of [
    ["down", /couldn't be asked just now/],
    ["starting", /has just started/],
  ] as const) {
    await control("live", { mode });
    await page.goto("/catalogue?need=unprotected");
    await expect(main(page).getByText(why)).toContainText("Every car is shown.");
    await expect(card(page, "K 9")).toBeVisible();
    await expect(main(page).getByText(/not protected/i)).toHaveCount(0);
    await page.goto(`/catalogue?car=${VELA}`);
    await expect(side(page, "QX")).toContainText("Not known");
    await proof(page, `protection-${mode}`);
    await page.goto("/catalogue?brand=lumora");
    await expect(figure(page, "Pictures protected")).toContainText("Not known");
  }
});

test("without the secret, the pages say they aren't connected", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: "http://localhost:3101" });
  const page = await context.newPage();
  await signInFully(page, OWNER, "/distribution");
  await expect(main(page).getByText(/^The website lists aren't connected yet/)).toBeVisible();
  await page.goto(`/catalogue?car=${VELA}`);
  await expect(region(page, "Protection")).toContainText("isn't connected to today's configurator");
  expect(await calls("/api/internal/")).toBe(0);
  await context.close();
});

test("the Catalogue leads to where it's shown, already filtered", async ({ page }) => {
  await signInFully(page, OWNER);
  await page.goto("/catalogue?brand=lumora");
  await region(page, "Go to")
    .getByRole("link", { name: /^Where it's shown/ })
    .click();
  await expect(page).toHaveURL(/\/distribution\?brand=lumora$/);
  await expect(main(page).getByRole("combobox", { name: "Brand" })).toHaveValue("lumora");
});

const PARTS = {
  where: "/distribution",
  "where-cars": "/distribution?view=cars",
  "where-car": `/distribution?car=${VELA}`,
  "protection-cars": "/catalogue?need=unprotected",
  "protection-brand": "/catalogue?brand=lumora",
  "protection-car": `/catalogue?car=${VELA}`,
};

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("every part fits, targets are 44 px, axe finds nothing", async ({ page }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, OWNER, "/distribution");
        for (const [part, address] of Object.entries(PARTS)) {
          await page.goto(address);
          await expect(main(page).getByText(/^For viewing only/)).toBeVisible();
          if (part.startsWith("protection"))
            await expect(
              main(page)
                .getByText(/not protected/i)
                .first(),
            ).toBeVisible();
          await proof(page, `${part}-${width}-${colorScheme}`);
          const layout = await page.evaluate(() => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth,
            small: [
              ...document.querySelectorAll(
                "main button, main a, main select, main label:has(input)",
              ),
            ].flatMap((el) => {
              const box = el.getBoundingClientRect();
              const shown = box.width > 0 && box.height > 0;
              return shown && (box.width < 44 || box.height < 44) ? [el.textContent] : [];
            }),
          }));
          expect.soft(layout, part).toEqual({ overflows: false, small: [] });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              violations.map(
                (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
              ),
              part,
            )
            .toEqual([]);
        }
      });
    });
  }
}
