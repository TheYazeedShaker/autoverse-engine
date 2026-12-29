// The cars' small pictures (A12) through the built admin and the contract fake: made by somebody who may,
// served after the staff check with a private cache, refused to everybody else, and off with its flag.
import { expect, test, type Page } from "@playwright/test";
import { control, requestLog, signInFully, staffEmail } from "./helpers";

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
