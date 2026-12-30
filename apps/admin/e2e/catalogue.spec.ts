// The Cars pages (A12), view only, in a real browser against the built admin and the contract fake: the
// cars by brand, one brand, one car with its configurator's settings, the links to hand out, the market,
// what each role is shown, the kill path, every state, and the layout with axe at 390, 768 and 1440 px in both themes. Made-up cars only.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { control, expectShell, proof, requestLog, signInFully, staffEmail } from "./helpers";

const OWNER = staffEmail("superadmin");
const VELA = "/catalogue?car=ca400000-0000-4000-8000-000000000002";
const HYBRID = "/catalogue?car=ca400000-0000-4000-8000-000000000003";
const ELECTRIC = "/catalogue?car=ca400000-0000-4000-8000-000000000004";
const SERVER = "https://configurator.example.test";
const main = (page: Page) => page.getByRole("main");
const row = (page: Page, car: string) => page.getByRole("row").filter({ hasText: car });
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const card = (page: Page, car: string) =>
  main(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: car, exact: true }) });
const figure = (page: Page, name: string) =>
  region(page, "Summary").locator("dl").filter({ hasText: name });
const reads = async () =>
  (await requestLog()).filter((r) => r.path.includes("/rpc/admin_catalogue_")).length;
const calls = async (name: string) =>
  (await requestLog()).filter((r) => r.path.endsWith(`/rpc/${name}`)).length;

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
  for (const other of ["analytics", "clients", "leads-flag", "changes-flag"])
    await control(other, { enabled: true });
});

test("the cars: brands that open and close, figures, search, filters, sort and the table", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/catalogue");
  await expectShell(page, "Fixture superadmin, Owner", "Catalogue");
  await expect(figure(page, "Cars").first()).toContainText("4");
  await expect(figure(page, "Configurators working")).toContainText("2 of 3");
  await expect(figure(page, "Configurators working")).toContainText("1 not working");
  await expect(figure(page, "Visits that used one")).toContainText("952");
  await expect(figure(page, "Cars without a price")).toContainText("2");

  const vela = card(page, "Vela 3");
  await expect(vela).toContainText("QX · QY");
  await expect(vela).toContainText("QXD 129,900");
  await expect(vela).toContainText("QYD 88,000.50");
  await expect(vela).toContainText("912 used it");
  await expect(vela.getByRole("img", { name: "Vela 3, side view" })).toBeVisible();
  // Sold in two markets, under two brands in today's configurator: each link has its own brand in it.
  const open3 = (market: string) =>
    vela.getByRole("link", { name: `Open the configurator, ${market}, for Vela 3, in a new tab` });
  await expect(open3("QX")).toHaveAttribute("href", `${SERVER}/Lumora/Lumoravela3/`);
  await expect(open3("QY")).toHaveAttribute("href", `${SERVER}/Lumoraqy/Lumora%20qyvela_3/`);
  // A car the configurator doesn't have gets no link.
  await expect(card(page, "Orin Electric").getByRole("link")).toHaveCount(1);
  await expect(card(page, "Orin Electric")).toContainText("QXD 91,000");

  // A price that isn't the maker's own says so, and only that one.
  await expect(card(page, "Orin Electric")).toContainText("Not official");
  await expect(vela).not.toContainText("Not official");
  await expect(vela).toContainText("2 trims · 3 colours · 1 interior");
  await expect(vela).toContainText("In the showroom: QX");
  await expect(card(page, "Orin Electric")).toContainText("Not in the showroom");
  await expect(card(page, "K 9")).not.toContainText("showroom");

  const before = await reads();
  // The most used brand comes first.
  await expect(page.locator("main button[aria-expanded]").first()).toContainText("Lumora");
  await page.getByRole("button", { name: /^Lumora / }).click();
  await expect(vela).toHaveCount(0);
  await page.getByRole("button", { name: "Open all" }).click();
  await expect(vela).toBeVisible();
  await page.getByRole("button", { name: "Close all" }).click();
  await expect(card(page, "K 9")).toHaveCount(0);

  // Searching opens what it finds, by client too.
  await page.getByRole("searchbox").fill("fixture mot");
  await expect(card(page, "K 9")).toBeVisible();
  await expect(main(page).getByText("1 of 4 cars")).toBeVisible();
  await page.getByRole("searchbox").fill("nothing like it");
  await expect(main(page).getByText(/^No car matches/)).toBeVisible();
  await page.getByRole("searchbox").fill("");

  const need = page.getByRole("button", { name: /Configurator not working$/ });
  await need.click();
  await expect(need).toHaveAttribute("aria-pressed", "true");
  await expect(main(page).getByText("1 of 4 cars · configurator not working")).toBeVisible();
  await need.click();

  const unofficial = page.getByRole("button", { name: /Price not official$/ });
  await unofficial.click();
  await expect(main(page).getByText("1 of 4 cars · price not official")).toBeVisible();
  await unofficial.click();

  await page.getByRole("radio", { name: "Table" }).click();
  await page.getByRole("combobox", { name: "Sort" }).selectOption("name");
  await page.getByRole("button", { name: "Open all" }).click();
  await expect(row(page, "Vela 3")).toContainText("QXD 129,900");
  await expect(row(page, "Orin Electric")).toContainText("Not official");
  await expect(page.locator("main button[aria-expanded]").first()).toContainText("Kestrane");
  // All of that was in the browser.
  expect(await reads()).toBe(before);
});

test("the market in the top bar filters the cars, counts, prices and links everywhere", async ({
  page,
}) => {
  await signInFully(page, OWNER, "/catalogue");
  await chooseMarket(page, "QY");
  await expect(card(page, "K 9")).toHaveCount(0);
  await expect(figure(page, "Cars").first()).toContainText("1");
  await expect(figure(page, "Visits that used one")).toContainText("12");
  await expect(card(page, "Vela 3")).toContainText("QYD 88,000.50");
  await expect(card(page, "Vela 3")).not.toContainText("QXD");

  await page.getByRole("link", { name: "Links to hand out", exact: true }).first().click();
  await expect(page.getByRole("row")).toHaveCount(2);
  await expect(row(page, "Vela 3").getByRole("link", { name: /^Open the/ })).toHaveAttribute(
    "href",
    `${SERVER}/Lumoraqy/Lumora%20qyvela_3/`,
  );
  await page.goto("/catalogue?view=brands");
  await expect(row(page, "Lumora")).toContainText("QY");
  await expect(row(page, "Kestrane")).toHaveCount(0);
  await page.goto("/catalogue?brand=lumora");
  await expect(main(page).getByText("QY · 1 car · no client linked")).toBeVisible();
  await page.goto(VELA);
  await expect(region(page, "Trims and prices").getByRole("columnheader")).toHaveText([
    "Trim",
    "QY",
  ]);
  // A car of another market says so instead of looking lost.
  await page.goto(ELECTRIC);
  await expect(main(page).getByText(/^Orin Electric isn't in QY/)).toBeVisible();
  await page.goto("/catalogue?brand=kestrane");
  await expect(main(page).getByText(/^No car is in QY yet/)).toBeVisible();
});

test("a brand, and its links onward with the brand in them", async ({ page }) => {
  await signInFully(page, OWNER, "/catalogue");
  await page.getByRole("link", { name: "Open brand: Lumora" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Lumora", exact: true })).toBeVisible();
  await expect(row(page, "Vela 3")).toContainText("912");
  const go = region(page, "Go to");
  const analytics = go.getByRole("link", { name: /^Analytics/ });
  await expect(analytics).toHaveCount(1);
  await expect(analytics).toHaveAttribute("href", "/analytics?brand=lumora");
  await expect(go.getByRole("link", { name: /^Leads/ })).toHaveAttribute(
    "href",
    "/leads?brand=lumora",
  );
  // Not built yet, so not offered.
  for (const later of ["Brochures", "Protection", "Where it's shown"])
    await expect(go.getByRole("link", { name: later })).toHaveCount(0);

  const add = page.getByRole("link", { name: /^Add a car\. Opens the current admin/ });
  await expect(add).toHaveAttribute("href", `${SERVER}/admin?brand=lumora`);
  await expect(add).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: /^Link a client\./ })).toHaveAttribute(
    "href",
    `${SERVER}/admin/clients/lumora`,
  );

  await region(page, "What still needs work")
    .getByRole("link", { name: /without a price/ })
    .click();
  await expect(page.getByRole("searchbox")).toHaveValue("Lumora");
  await expect(main(page).getByText("1 of 4 cars · no price")).toBeVisible();

  await page.goto("/catalogue?brand=kestrane");
  await expect(region(page, "Go to").getByRole("link", { name: /^Client/ })).toHaveAttribute(
    "href",
    /^\/clients\?client=/,
  );
});

test("one car: its overview, its configurator's settings, and everything else", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await page.goto(VELA);
  const hero = region(page, "Vela 3");
  await expect(hero).toContainText("in QX and QY · 2 trims · 3 colours · 1 interior");
  await expect(hero).toContainText("912");
  await expect(hero).toContainText("5,060");
  await expect(hero).toContainText("96.6%");
  await expect(region(page, "Where this car is")).toContainText("Not working");
  await expect(region(page, "Where this car is")).toContainText("In the showroom: QX");
  await expect(region(page, "Go to").getByRole("link", { name: /^Analytics/ })).toHaveAttribute(
    "href",
    VELA.replace("/catalogue", "/analytics"),
  );
  const trims = region(page, "Trims and prices");
  await expect(trims.getByRole("table")).toContainText("QXD 145,900");
  await expect(trims.getByRole("table")).toContainText("On request");
  await expect(region(page, "What still needs work").getByRole("listitem")).toHaveCount(2);
  await expect(hero.getByRole("link", { name: /^Edit this car, QY\./ })).toHaveAttribute(
    "href",
    `${SERVER}/admin?brand=lumora-qy`,
  );

  const open = (name: string) => main(page).getByRole("link", { name, exact: true }).click();
  await open("Setup");
  await expect(page.getByRole("heading", { name: "QX configurator" })).toBeVisible();
  await expect(region(page, "Turning the car")).toContainText("3 px a picture");
  await expect(region(page, "Turning the car")).toContainText("The other way");
  await expect(
    region(page, "What visitors see")
      .getByRole("listitem")
      .filter({ hasText: /^Price/ }),
  ).toContainText("Hidden");
  await expect(region(page, "Text style")).toContainText("Fixture Sans");
  await expect(region(page, "Day and night")).toContainText("122");
  await expect(region(page, "Turning the car")).toContainText("Base 92, Top Line 92");
  await expect(region(page, "Turning the car")).toContainText("A film");
  const apart = region(page, "Different between QX and QY").getByRole("listitem");
  await expect(apart).toHaveText([
    "Drag sensitivity: 3 px a picture in QX, 9 px a picture in QY",
    "Ambient light: A film in QX, A 360° panorama in QY",
    "Price: Hidden in QX, Shown in QY",
  ]);
  // The other market's own settings, and the current admin's page for that one.
  await page
    .getByRole("navigation", { name: "Which configurator" })
    .getByRole("link", { name: "QY" })
    .click();
  await expect(page.getByRole("heading", { name: "QY configurator" })).toBeVisible();
  await expect(region(page, "Turning the car")).toContainText("9 px a picture");
  await expect(main(page).getByRole("link", { name: /^Edit in today's admin\. / })).toHaveAttribute(
    "href",
    `${SERVER}/admin?brand=lumora-qy`,
  );
  await open("Interactions");
  await expect(page.getByRole("heading", { name: "QY configurator" })).toBeVisible();
  await expect(region(page, "Different between QY and QX").getByRole("listitem")).toHaveText([
    "Doors, starts at picture: 11 in QY, 9 in QX",
  ]);
  await expect(region(page, "Doors")).toContainText("Picture 2: 43.8% across, 47.6% down");
  await expect(region(page, "Doors")).toContainText("Goes straight back to the car");
  await expect(region(page, "Car used behind the interactions")).toContainText("Pearl White");
  // Only to look at: nothing here can be typed in or pressed.
  await expect(main(page).locator("button, input, select, textarea")).toHaveCount(0);

  await open("Overview");
  await main(page)
    .getByRole("link", { name: /^Names and classification/ })
    .click();
  await expect(region(page, "Names")).toContainText("فيلا 3");
  await page.goto(`${VELA}&tab=options`);
  await expect(region(page, "Exterior colours")).toContainText("Only on Top Line");
  // Showroom display data: option prices, "coming soon" and "can't be ordered" aren't shown.
  await expect(main(page).getByText(/QXD|Arrives in May|Coming soon/)).toHaveCount(0);
  await page.goto(`${VELA}&tab=specs`);
  await expect(region(page, "Battery and charging")).toContainText("Differs by trim");
});

test("an interaction's button is shown on the car's own pictures, made once", async ({ page }) => {
  await control("car-pictures", { enabled: true });
  await signInFully(page, OWNER);
  const asked = async () =>
    (await requestLog()).filter((r) => r.path === "/api/internal/turn-frame").length;
  const doors = region(page, "Doors");
  await page.goto(`${VELA}&tab=interactions`);
  const pictures = doors.locator("[data-turn-picture]");
  await expect(pictures).toHaveCount(2);
  for (const [n, end, number] of [
    [0, "A", 2],
    [1, "B", 16],
  ] as const) {
    const one = pictures.nth(n);
    await expect(one).toHaveAttribute("data-turn-picture", "picture");
    const img = one.getByRole("img", {
      name: `Doors, position ${end}: the car on picture ${number} of its turn`,
    });
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(640);
    // The mark's middle is where the configurator puts the button.
    const [frame, mark] = [await one.boundingBox(), await one.locator("[data-spot]").boundingBox()];
    if (!frame || !mark) throw new Error("not drawn");
    const across = ((mark.x + mark.width / 2 - frame.x) / frame.width) * 100;
    const down = ((mark.y + mark.height / 2 - frame.y) / frame.height) * 100;
    expect(Math.abs(across - (end === "A" ? 43.8 : 23.3))).toBeLessThan(0.6);
    expect(Math.abs(down - (end === "A" ? 47.6 : 47.4))).toBeLessThan(0.6);
  }
  expect(await asked()).toBe(2);
  // Kept: opened again, even by somebody else, nothing more is asked of the configurator.
  await page.reload();
  await expect(doors.locator('[data-turn-picture="picture"]')).toHaveCount(2);
  await page.context().clearCookies();
  await signInFully(page, staffEmail("read_only"));
  await page.goto(`${VELA}&tab=interactions`);
  await expect(doors.locator('[data-turn-picture="picture"]')).toHaveCount(2);
  expect(await asked()).toBe(2);
  // The other market has its own configurator, so its own pictures: somebody who can't make them is told.
  await page.goto(`${VELA}&tab=interactions&side=QY`);
  await expect(doors).toContainText("This picture hasn't been made yet.");
  await expect(main(page).getByText("Only signed-in staff can see these pictures.")).toBeVisible();
});

for (const [frames, why] of [
  ["none", "The configurator has no picture with this number."],
  ["changed", /has another colour or trim than here/],
  ["older", "This picture can't be fetched from the configurator yet."],
  ["down", "This picture couldn't be made or read."],
] as const) {
  test(`a picture that can't be had says why, and nothing is drawn: ${frames}`, async ({
    page,
  }) => {
    await control("car-pictures", { enabled: true, frames });
    await signInFully(page, OWNER);
    await page.goto(`${VELA}&tab=interactions`);
    const doors = region(page, "Doors");
    await expect(doors.locator('[data-turn-picture="none"]')).toHaveText([why, why]);
    await expect(doors.getByRole("img")).toHaveCount(0);
  });
}

test("with the cars' pictures switched off, the tab says so and asks for none", async ({
  page,
}) => {
  await signInFully(page, OWNER);
  await page.goto(`${VELA}&tab=interactions`);
  await expect(region(page, "Doors")).toContainText("The cars' pictures are switched off.");
  expect((await requestLog()).some((r) => r.path.includes("turn-frame"))).toBe(false);
});

test("a price that isn't official says so, with where and when it was seen", async ({ page }) => {
  await signInFully(page, OWNER);
  await page.goto(ELECTRIC);
  const one = row(page, "One");
  await expect(one).toContainText("QXD 91,000");
  await expect(one).toContainText("Not official");
  await expect(one).toContainText("Seen 20 Dec 2026");
  const source = one.getByRole("link", { name: /prices\.example\.test, in a new tab$/ });
  await expect(source).toHaveAttribute("href", "https://www.prices.example.test/orin");
  await expect(source).toHaveAttribute("rel", "noopener noreferrer");
  await expect(region(page, "What still needs work")).toContainText(
    "Find the official price for QX",
  );
  await expect(region(page, "Where this car is")).toContainText("Not in the showroom");
  await page.goto(`${ELECTRIC}&tab=trims`);
  await expect(main(page).getByText("Not official")).toBeVisible();
});

test("one car's brochures, in the markets shown", async ({ page }) => {
  await signInFully(page, OWNER);
  await page.goto(VELA);
  const where = region(page, "Where this car is");
  await expect(where).toContainText("Brochure, QXPublished");
  await expect(where).toContainText("Brochure, QYIn progress");
  await page.goto(HYBRID);
  await expect(where).toContainText("Not started");
  // Live from the brochure site's own files, with a new version started.
  await page.goto("/catalogue?car=ca400000-0000-4000-8000-000000000001");
  await expect(where).toContainText("Brochure, QXPublishedNew version in progress");
  await chooseMarket(page, "QY");
  await page.goto(VELA);
  await expect(where).toContainText("Brochure, QY");
  await expect(where).not.toContainText("Brochure, QX");
});

test("a database without the sides yet shows the main market's settings, and says so", async ({
  page,
}) => {
  await control("cars", { mode: "before-sides" });
  await signInFully(page, OWNER, "/catalogue");
  await expect(card(page, "Vela 3")).toBeVisible();
  await expect(main(page).getByText(/showroom/)).toHaveCount(0);
  await expect(main(page).getByText(/couldn't be loaded/)).toHaveCount(0);
  await page.goto(`${VELA}&tab=setup`);
  await expect(main(page).getByText(/^These are QX's settings\. QY has settings/)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Which configurator" })).toHaveCount(0);
});

test("links to hand out: the address and the website code, copied exactly", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signInFully(page, OWNER, "/catalogue");
  await page.goto("/catalogue?view=links&brand=lumora");
  await expect(row(page, "Vela 3")).toHaveCount(2);
  await expect(row(page, "K 9")).toHaveCount(0);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole("button", { name: "Copy link: Vela 3, QY" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await copied()).toBe(`${SERVER}/Lumoraqy/Lumora%20qyvela_3/`);
  await page.getByRole("button", { name: "Copy code: Vela 3, QX" }).click();
  await expect.poll(copied).toContain(`<iframe src="${SERVER}/Lumora/Lumoravela3/"`);
});

test("an artist: cars to change, and nothing of analytics, clients, leads or health", async ({
  page,
}) => {
  await signInFully(page, staffEmail("artist"), "/catalogue");
  await expect(card(page, "Vela 3")).toContainText("QXD 129,900");
  await expect(card(page, "Vela 3")).not.toContainText("used it");
  await expect(region(page, "Summary").locator("dl")).toHaveCount(2);
  await expect(page.getByRole("button", { name: /No client linked$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Add a car/ })).toBeVisible();
  for (const name of [
    "admin_analytics_period_totals",
    "admin_clients",
    "admin_ops_uptime",
    "admin_ops_failing_streaks",
  ])
    expect(await calls(name), name).toBe(0);
  await page.goto(VELA);
  await expect(region(page, "Go to").getByRole("link")).toHaveText([
    /^Links to hand out/,
    /^Changes/,
  ]);
  await expect(main(page).getByRole("alert")).toHaveCount(0);
});

test("a viewer can't change a car, and a switched off page isn't linked", async ({ page }) => {
  await control("analytics", { enabled: false });
  await signInFully(page, staffEmail("read_only"), "/catalogue");
  await expect(card(page, "K 9")).toBeVisible();
  await expect(page.getByRole("link", { name: /current admin/ })).toHaveCount(0);
  await expect(main(page).getByRole("link", { name: /^Analytics/ })).toHaveCount(0);
  expect(await calls("admin_analytics_period_totals")).toBe(0);
});

test("a role without the area is refused", async ({ page }) => {
  await signInFully(page, staffEmail("finance"));
  await page.goto("/catalogue");
  await expect(page).toHaveURL(/\/no-access$/);
  expect(await reads()).toBe(0);
});

test("what can't be read leaves a gap and says which; the cars still show", async ({ page }) => {
  await control("analytics", { mode: "down" });
  await control("clients", { mode: "down" });
  await signInFully(page, OWNER, "/catalogue");
  await expect(card(page, "K 9")).toBeVisible();
  for (const line of [
    "How much each car is used",
    "The clients",
    "Whether each configurator works",
  ])
    await expect(main(page).getByText(new RegExp(`^${line} couldn't be loaded`))).toBeVisible();
  await expect(main(page).getByText(/used it/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /No client linked$/ })).toHaveCount(0);
  await proof(page, "cars-gaps");
});

test("before the import, failed, not connected, a missing car and loading each say so", async ({
  page,
}) => {
  await control("cars", { mode: "empty" });
  await signInFully(page, OWNER, "/catalogue");
  await expect(
    page.getByRole("heading", { name: "Today's cars haven't been brought in yet." }),
  ).toBeVisible();
  await proof(page, "cars-empty");
  await page.goto(VELA);
  await expect(main(page).getByText("This car isn't here.")).toBeVisible();

  await control("cars", { mode: "down" });
  await page.goto("/catalogue");
  await expect(main(page).getByRole("alert")).toContainText("The cars couldn't be loaded.");
  await control("cars", { mode: "normal" });
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(card(page, "Vela 3")).toBeVisible();

  await control("cars", { mode: "missing" });
  await page.goto("/catalogue");
  await expect(page.getByRole("heading", { name: "This page isn't connected yet." })).toBeVisible();

  await control("cars", { mode: "slow" });
  await page.goto("/catalogue", { waitUntil: "commit" });
  await expect(main(page).getByRole("status").first()).toHaveText("Loading the cars…");
  await expect(card(page, "Vela 3")).toBeVisible();
});

test("a car with almost nothing recorded says what isn't there", async ({ page }) => {
  await signInFully(page, OWNER);
  for (const [tab, words] of [
    ["setup", "No configurator settings are recorded for this car yet."],
    ["interactions", "No configurator settings are recorded for this car yet."],
    ["stats", "No figures are recorded for this car yet."],
    ["trims", "This car has no trims."],
    ["options", "This car has no colours or other options."],
    ["specs", "No specifications are recorded for this car yet."],
    ["media", "No pictures are recorded for this car yet."],
  ] as const) {
    await page.goto(`${HYBRID}&tab=${tab}`);
    await expect(main(page).getByText(words)).toBeVisible();
  }
  // A trim without a price says so for each market.
  await page.goto(ELECTRIC);
  await expect(row(page, "One").getByText("No price yet")).toHaveCount(1);
  await expect(main(page).getByText("No links to hand out here.")).toBeVisible();
  // A settings document nobody can read is empty facts, not a broken page.
  await page.goto("/catalogue?car=ca400000-0000-4000-8000-000000000001&tab=interactions");
  await expect(main(page).getByText("This car has no interactions.")).toBeVisible();
});

test("switched off, the page is the shell and no car is read", async ({ page }) => {
  await control("cars", { enabled: false });
  await signInFully(page, OWNER, "/catalogue");
  await expect(main(page).getByText("Catalogue arrives in A12.")).toBeVisible();
  expect(await reads()).toBe(0);
});

const PARTS = {
  cars: "/catalogue",
  brands: "/catalogue?view=brands",
  links: "/catalogue?view=links",
  brand: "/catalogue?brand=lumora",
  overview: VELA,
  unofficial: ELECTRIC,
  setup: `${VELA}&tab=setup`,
  interactions: `${VELA}&tab=interactions`,
  identity: `${VELA}&tab=identity`,
  options: `${VELA}&tab=options`,
  specs: `${VELA}&tab=specs`,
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
        await signInFully(page, OWNER, "/catalogue");
        const check = async (part: string) => {
          await expect(main(page).getByText(/still added and changed/)).toBeVisible();
          await proof(page, `cars-${part}-${width}-${colorScheme}`);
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
        };
        for (const [part, address] of Object.entries(PARTS)) {
          // The car's own pictures behind the buttons; every other part as it is without any.
          await control("car-pictures", { enabled: part === "interactions" });
          await page.goto(address);
          if (part === "interactions")
            await expect(page.locator('[data-turn-picture="picture"]')).toHaveCount(2);
          await check(part);
        }
        await page.goto("/catalogue?need=price");
        await page.getByRole("radio", { name: "Table" }).click();
        await check("table");
      });
    });
  }
}
