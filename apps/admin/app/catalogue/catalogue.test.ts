import { describe, expect, it, vi } from "vitest";
import { answerCatalogue } from "../../e2e/fake-stack/catalogue.mjs";
import { configuratorLinks, configuratorOrigin, configuratorUrl } from "./configurator";
import { carsHref, parseCarsQuery } from "./query";
import { CarAnswer, CarsAnswer, readCar, readCars } from "./read";
import { readSettings } from "./settings";
import { idWords, money, pricesFrom, priceWords, statWords } from "./words";

const VELA = "ca400000-0000-4000-8000-000000000002";

describe("the address", () => {
  it("keeps a brand, a car and a tab, and drops anything else", () => {
    expect(parseCarsQuery({ brand: "lumora", car: VELA, tab: "trims" })).toEqual({
      brand: "lumora",
      car: VELA,
      tab: "trims",
      importing: false,
    });
    expect(parseCarsQuery({ brand: "../x", car: "1", tab: ["trims", "media"] })).toEqual({
      brand: null,
      car: null,
      tab: "identity",
      importing: false,
    });
    expect(parseCarsQuery({ view: "import" }).importing).toBe(true);
  });

  it("writes what it reads", () => {
    expect(carsHref({})).toBe("/catalogue");
    expect(carsHref({ brand: "lumora", tab: "trims" })).toBe("/catalogue?brand=lumora");
    expect(carsHref({ car: VELA, tab: "identity" })).toBe(`/catalogue?car=${VELA}`);
    expect(carsHref({ car: VELA, tab: "media" })).toBe(`/catalogue?car=${VELA}&tab=media`);
  });
});

describe("the configurator's links", () => {
  const url = (brand_name: string, model_name: string) =>
    configuratorUrl({ brand_name, model_name }, "https://c.example.test");

  it("name a car as the configurator server does", () => {
    expect(url("Lumora", "Vela 3")).toBe("https://c.example.test/Lumora/Lumoravela3/");
    // A car whose name opens with the brand doesn't repeat it.
    expect(url("KX", "KX 5")).toBe("https://c.example.test/KX/KX5/");
    expect(url("Two Words", "One")).toBe("https://c.example.test/TwoWords/Two%20Wordsone/");
    expect(url("A/B", "?x")).toBe("https://c.example.test/A%2FB/A%2FB%3Fx/");
  });

  const link = (model_id: string, market_code: string | null, brand_name: string) => ({
    model_id,
    market_code,
    brand_name,
    model_name: "Vela 3",
  });

  it("one brand that is two there: each market's link has its own old brand in it", () => {
    const links = configuratorLinks(
      [link("a", "QX", "Lumora"), link("a", "QY", "Lumora qy"), link("b", "QX", "Lumora")],
      "https://c.example.test",
    );
    expect(links.get("a")).toEqual([
      { href: "https://c.example.test/Lumora/Lumoravela3/", market: "QX" },
      { href: "https://c.example.test/Lumoraqy/Lumora%20qyvela3/", market: "QY" },
    ]);
    // One side only: no market to tell apart.
    expect(links.get("b")?.[0]?.market).toBeNull();
  });

  it("are absent without the setting, or with one that isn't https", () => {
    for (const bad of ["", "not a url", "http://c.example.test", "javascript:alert(1)"])
      expect(configuratorLinks([link("a", null, "L")], configuratorOrigin(bad)).size).toBe(0);
    expect(configuratorOrigin("https://c.example.test/any/path")).toBe("https://c.example.test");
  });
});

describe("the words", () => {
  it("writes money with its currency, and decimals only when there are some", () => {
    expect(money(129900, "QXD")).toBe("QXD 129,900");
    expect(money(88000.5, "QYD")).toBe("QYD 88,000.50");
    const prices = [
      { market_code: "QX", currency: "QXD", amount: 1 },
      { market_code: "QY", currency: "QYD", amount: 2 },
    ];
    expect(pricesFrom(prices, null)).toEqual(["QXD 1", "QYD 2"]);
    expect(pricesFrom(prices, "QY")).toEqual(["QYD 2"]);
    expect(pricesFrom([], null)).toEqual([]);
  });

  it("tells a price on request from one nobody set", () => {
    expect(priceWords(undefined, "QXD")).toBe("Not set");
    expect(priceWords({ market_code: "QX", amount: null, on_request: true }, "QXD")).toBe(
      "On request",
    );
  });

  it("leaves out a figure that isn't recorded", () => {
    const none = { accel_0_100_s: null, top_speed_kph: null, torque_nm: null, seats: null };
    expect(statWords({ ...none, power_hp: 1210 })).toEqual([{ label: "Power", value: "1,210 hp" }]);
    expect(idWords("Pearl_White")).toBe("Pearl White");
  });
});

describe("the settings document", () => {
  it("is read loosely: what can't be read is left out, never a failed page", () => {
    for (const document of [
      {},
      { model: 1, lightings: 2, defaults: null, ui: [], interactions: {} },
    ])
      expect(readSettings(document)).toMatchObject({ model: {}, lightings: [], interactions: [] });
    const read = readSettings({
      lightings: [{ label: "Outdoor" }, 5],
      interactions: [{ id: "a", label: "Doors", totalFrames: "x", visibleRange: [1] }],
    });
    expect(read.lightings).toEqual([{ label: "Outdoor" }]);
    expect(read.interactions[0]?.label).toBe("Doors");
    expect(read.interactions[0]?.totalFrames).toBeUndefined();
  });
});

describe("the reads", () => {
  it("the fake answers as the page expects", () => {
    const list = CarsAnswer.parse(
      answerCatalogue("normal", "admin_catalogue_cars", {}, "superadmin").body,
    );
    expect(list.cars.length).toBeGreaterThan(3);
    for (const { id } of list.cars)
      CarAnswer.parse(
        answerCatalogue("normal", "admin_catalogue_car", { p_model_id: id }, "ops").body,
      );
  });

  const client = (answer: unknown) => {
    const done = { retry: () => done, abortSignal: () => Promise.resolve(answer) };
    return { rpc: () => done } as never;
  };

  it.each([
    ["PGRST202", "missing"],
    ["42501", "refused"],
    ["PT404", "not_found"],
    ["57014", "failed"],
  ])("answers %s as %s, and never logs a car", async (code, kind) => {
    const log = vi.fn();
    const answer = { data: null, error: { code, message: "Vela 3" } };
    expect(await readCar(client(answer), VELA, log)).toEqual({ kind });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Vela|ca400000/);
  });

  it("refuses an answer of another shape", async () => {
    const log = vi.fn();
    expect(await readCars(client({ data: { cars: [{}] }, error: null }), log)).toEqual({
      kind: "failed",
    });
    expect(log).toHaveBeenCalledWith("error", "catalogue_read_failed", {
      read: "cars",
      reason: "shape",
    });
  });

  it("drops an Enhanced link that isn't https", () => {
    const { body } = answerCatalogue("normal", "admin_catalogue_car", { p_model_id: VELA }, "ops");
    const bad = { ...(body as object), enhanced_url: "javascript:alert(1)" };
    expect(CarAnswer.parse(bad).enhanced_url).toBeNull();
  });
});
