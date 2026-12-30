// The cars' small pictures (A12) through the built admin and the contract fake: made by somebody who may,
// served after the staff check with a private cache, refused to everybody else, and off with its flag.
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { control, proof, requestLog, signInFully, staffEmail } from "./helpers";

const CAR = { brand: "fxa", model: "alpha-01" };
const ADDRESS = "/catalogue/picture?brand=fxa&model=alpha-01&v=1";

/** From the page itself, as the button does, so the browser adds what a browser adds. */
const make = (page: Page, car: Record<string, string> = CAR) =>
  page.evaluate(async (body) => {
    const r = await fetch("/catalogue/picture/make", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    return {
      status: r.status,
      redirected: r.redirected,
      result: /"result":"(\w+)"/.exec(text)?.[1],
    };
  }, car);
const see = (page: Page, address = ADDRESS) =>
  page.evaluate(async (path) => {
    const r = await fetch(path, { cache: "no-store" });
    const of = (name: string) => r.headers.get(name);
    return { status: r.status, type: of("content-type"), cache: of("cache-control"), url: r.url };
  }, address);

test.beforeEach(async () => {
  await control("reset");
  await control("cars", { enabled: true, mode: "figures" });
  await control("car-pictures", { enabled: true });
});

test("made once by somebody who may, then seen by every reader, kept by their browser only", async ({
  page,
}) => {
  await signInFully(page, staffEmail("artist"));
  expect((await see(page)).status).toBe(404);
  expect(await make(page)).toMatchObject({ status: 200, result: "made" });
  expect(await see(page)).toMatchObject({
    status: 200,
    type: "image/webp",
    cache: "private, max-age=3600",
  });
  // Only that address: the pages around it, and a picture that isn't there, are never kept.
  for (const path of ["/", "/catalogue", "/catalogue/picture?brand=fxa&model=alpha-02"])
    expect((await see(page, path)).cache).toBe("private, no-store");
  // As a picture on a page: the content policy lets it, and it has its size.
  const size = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, ADDRESS);
  expect(size).toEqual([640, 360]);
  expect(await make(page, { brand: "fixture-one", model: "m2" })).toMatchObject({ result: "none" });
  expect(await make(page, { brand: "../x", model: "y" })).toMatchObject({ status: 400 });

  await page.context().clearCookies();
  await signInFully(page, staffEmail("read_only"));
  expect((await see(page)).status).toBe(200);
  const before = (await requestLog()).filter((r) => r.path.includes("car-frame")).length;
  expect((await make(page)).result).toBeUndefined();
  expect((await requestLog()).filter((r) => r.path.includes("car-frame"))).toHaveLength(before);

  // Finance can't open the Catalogue, so neither its pictures.
  await page.context().clearCookies();
  await signInFully(page, staffEmail("finance"));
  expect((await see(page)).url).toMatch(/\/no-access$/);
  await page.context().clearCookies();
  expect((await see(page)).url).toMatch(/\/sign-in/);
});

test("another site can't have one made, and the configurator's troubles are told apart", async ({
  page,
}) => {
  await signInFully(page, staffEmail("ops"));
  const forged = await page.request.post("/catalogue/picture/make", {
    data: CAR,
    headers: { origin: "https://elsewhere.example" },
  });
  expect(forged.status()).toBe(403);
  for (const [frames, result] of [
    ["busy", "busy"],
    ["down", "failed"],
    ["broken", "failed"],
  ]) {
    await control("car-pictures", { frames });
    expect((await make(page)).result).toBe(result);
  }
  expect((await see(page)).status).toBe(404);
});

test("the kill path: admin_car_pictures off, none is served and none is made", async ({ page }) => {
  await signInFully(page, staffEmail("ops"));
  expect((await make(page)).result).toBe("made");
  await control("car-pictures", { enabled: false });
  expect((await see(page)).status).toBe(404);
  expect(await make(page)).toMatchObject({ status: 404 });
});

const pictures = (page: Page) =>
  page.locator('main [data-car-picture="picture"] img').filter({ visible: true });
const VELA = "/catalogue?car=ca400000-0000-4000-8000-000000000002";

const askedFor = async () =>
  (await requestLog()).filter((r) => r.path.includes("car-frame")).length;

test("on the Catalogue: the missing ones make themselves for who may, then everybody sees them", async ({
  page,
}) => {
  await control("cars", { enabled: true, mode: "normal" });
  // Who may only read it sees the drawn cars, and nothing is made.
  await signInFully(page, staffEmail("read_only"), "/catalogue");
  await expect(page.locator('main [data-car-picture="drawn"]').first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await askedFor()).toBe(0);

  // Four: Vela 3 is sold in two markets, and one car is in no configurator.
  await page.context().clearCookies();
  await signInFully(page, staffEmail("artist"), "/catalogue");
  await expect(pictures(page)).toHaveCount(3);
  await expect.poll(askedFor).toBe(4);
  await expect(page.getByRole("button", { name: /picture/i })).toHaveCount(0);

  await page.getByText("Table", { exact: true }).click();
  await expect(pictures(page)).toHaveCount(3);
  await page.goto("/catalogue?brand=lumora");
  await expect(pictures(page)).toHaveCount(2);
  await page.goto(VELA);
  await expect(pictures(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: /picture/i })).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(await askedFor()).toBe(4);

  await page.context().clearCookies();
  await signInFully(page, staffEmail("read_only"));
  await page.goto(VELA);
  await expect(pictures(page)).toHaveCount(1);

  // The kill path: the drawn cars as they were, and nothing asked of the bucket.
  await control("car-pictures", { enabled: false });
  const before = (await requestLog()).length;
  await page.goto("/catalogue");
  await expect(page.locator("main [data-car-frame]").first()).toBeVisible();
  await expect(page.locator("main [data-car-picture]")).toHaveCount(0);
  expect((await requestLog()).slice(before).some((r) => r.path.includes("/storage/"))).toBe(false);
});

test("a car that can't be made isn't asked for again, and a busy configurator stops the rest", async ({
  page,
}) => {
  await control("cars", { enabled: true, mode: "normal" });
  await control("car-pictures", { frames: "busy" });
  await signInFully(page, staffEmail("ops"), "/catalogue");
  await expect.poll(askedFor).toBe(1);
  await page.waitForLoadState("networkidle");
  expect(await askedFor()).toBe(1);

  await control("car-pictures", { frames: "down" });
  await page.reload();
  await expect.poll(askedFor).toBe(5);
  await page.reload();
  await expect(page.locator('main [data-car-picture="drawn"]').first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await askedFor()).toBe(5);
});

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test.describe(`${width} px, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("the pictures fill their frames and fit, and axe finds nothing", async ({ page }) => {
        await control("cars", { enabled: true, mode: "normal" });
        await page.emulateMedia({ reducedMotion: "reduce", colorScheme });
        await signInFully(page, staffEmail("ops"));
        // One car stays drawn, so both kinds stand side by side.
        for (const car of [
          { brand: "lumora", model: "car-2" },
          { brand: "kestrane", model: "car-1" },
        ])
          expect((await make(page, car)).result).toBe("made");
        await page.context().clearCookies();
        await signInFully(page, staffEmail("read_only"));
        for (const [part, address] of [
          ["cards", "/catalogue"],
          ["rows", "/catalogue?brand=lumora"],
          ["car", VELA],
        ] as const) {
          await page.goto(address);
          await pictures(page).first().scrollIntoViewIfNeeded();
          await expect
            .poll(() =>
              pictures(page)
                .first()
                .evaluate((i: HTMLImageElement) => i.naturalWidth),
            )
            .toBe(640);
          await proof(page, `pictures-${part}-${width}-${colorScheme}`);
          const seen = await pictures(page)
            .first()
            .evaluate((img) => {
              const [a, b] = [img, img.parentElement ?? img].map((e) => e.getBoundingClientRect());
              return {
                fills: a?.width === b?.width && a?.height === b?.height && (a?.height ?? 0) > 0,
                overflows: document.documentElement.scrollWidth > window.innerWidth,
              };
            });
          expect.soft(seen, part).toEqual({ fills: true, overflows: false });
          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
          expect
            .soft(
              violations.map((v) => v.id),
              part,
            )
            .toEqual([]);
        }
      });
    });

for (const colorScheme of ["light", "dark"] as const)
  test.describe(`a car's page, ${colorScheme}`, () => {
    test.use({ colorScheme });
    test("shows the whole car at every width: the frame keeps the picture's 16:9", async ({
      page,
    }) => {
      await control("cars", { enabled: true, mode: "normal" });
      await signInFully(page, staffEmail("ops"));
      expect((await make(page, { brand: "lumora", model: "car-2" })).result).toBe("made");
      await page.context().clearCookies();
      await signInFully(page, staffEmail("read_only"));
      // The picture, the drawn car of one without, and the drawn car with pictures switched off.
      for (const [kind, address, enabled] of [
        ["picture", VELA, true],
        ["drawn", "/catalogue?car=ca400000-0000-4000-8000-000000000001", true],
        ["off", VELA, false],
      ] as const) {
        await control("car-pictures", { enabled });
        await page.goto(address);
        const hero = page.getByRole("region").filter({ has: page.locator("#car-name") });
        const frame = hero.locator("[data-picture-frame]");
        for (const [width, height] of [
          [390, 844],
          [768, 1024],
          [1024, 768],
          [1440, 900],
          [2560, 1440],
        ] as const) {
          await page.setViewportSize({ width, height });
          await expect(frame).toBeVisible();
          const at = await frame.boundingBox();
          const facts = await hero.locator("#car-name").locator("xpath=../..").boundingBox();
          const where = `${kind}, ${width} px`;
          expect.soft((at?.width ?? 0) / (at?.height ?? 1), where).toBeCloseTo(16 / 9, 1);
          // Its height stays sensible, and the facts keep room to be read.
          expect.soft(at?.height, where).toBeLessThan(400);
          expect.soft(facts?.width, where).toBeGreaterThan(300);
          expect
            .soft(
              await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
              where,
            )
            .toBe(false);
          await proof(page, `hero-${kind}-${width}-${colorScheme}`);
        }
      }
    });
  });
