import { describe, expect, it, vi } from "vitest";
import { answerCatalogue, CARS_ELSEWHERE } from "../../e2e/fake-stack/catalogue.mjs";
import type { StaffArea } from "../../lib/auth/roles";
import { configuratorOrigin, configuratorUrl, currentAdmin, websiteCode } from "./configurator";
import { groupByBrand, healthOf, type Sort } from "./groups";
import {
  asListed,
  buildCatalogue,
  goTo,
  inItsMarkets,
  type Health,
  type Sources,
  type UsageRow,
} from "./model";
import { carsHref, parseCarsQuery } from "./query";
import { CarAnswer, CarsAnswer, readCar, readCars, type CarLink } from "./read";
import { isShown, readSettings } from "./settings";
import { idWords, money, pricesFrom, priceWords, statWords } from "./words";

const VELA = "ca400000-0000-4000-8000-000000000002";

describe("the address", () => {
  it("keeps what it knows and drops the rest", () => {
    expect(parseCarsQuery({ brand: "lumora", car: VELA, tab: "trims" })).toMatchObject({
      brand: "lumora",
      car: VELA,
      tab: "trims",
    });
    expect(
      parseCarsQuery({
        brand: "../x",
        car: "1",
        tab: ["trims"],
        view: "x",
        need: "money",
        q: ["a"],
      }),
    ).toEqual({ view: "cars", brand: null, car: null, tab: "overview", need: null, q: "" });
  });

  it("writes what it reads", () => {
    expect(carsHref({})).toBe("/catalogue");
    for (const query of [
      { view: "links", brand: "lumora" },
      { view: "brands" },
      { need: "price", q: "Two Words & more" },
      { car: VELA, tab: "specs" },
    ] as const) {
      const params = Object.fromEntries(
        new URL(carsHref(query), "https://a.example.test").searchParams,
      );
      expect(parseCarsQuery(params)).toMatchObject(query);
    }
  });
});

const ORIGIN = "https://c.example.test";

describe("the configurator's links", () => {
  const url = (brand_name: string, model_name: string) =>
    configuratorUrl({ brand_name, model_name }, ORIGIN);

  it("name a car as the configurator server does", () => {
    expect(url("Lumora", "Vela 3")).toBe("https://c.example.test/Lumora/Lumoravela3/");
    // A car whose name opens with the brand doesn't repeat it.
    expect(url("KX", "KX 5")).toBe("https://c.example.test/KX/KX5/");
    expect(url("Two Words", "One")).toBe("https://c.example.test/TwoWords/Two%20Wordsone/");
    expect(url("A/B", "?x")).toBe("https://c.example.test/A%2FB/A%2FB%3Fx/");
  });

  it("need the setting, and need it to be https", () => {
    for (const bad of ["", "not a url", "http://c.example.test", "javascript:alert(1)"])
      expect(configuratorOrigin(bad)).toBeNull();
    expect(configuratorOrigin("https://c.example.test/any/path")).toBe(ORIGIN);
  });

  it("the website code is today's admin's, letter for letter", () => {
    const code = (brand_name: string, model_name: string) =>
      websiteCode({ brand_name, model_name }, ORIGIN);
    expect(code("Lumora qy", "Vela_3")).toBe(
      `<iframe src="https://c.example.test/Lumoraqy/Lumora qyvela_3/"
        title="Lumora qy Vela_3 configurator"
        style="width:100%;aspect-ratio:16/9;border:0"
        loading="lazy"
        allow="fullscreen"></iframe>`,
    );
    expect(code("KX", "KX 5")).toContain(`title="KX 5 configurator"`);
    // A name can't close the attribute or open a tag.
    expect(code(`A"><b`, "x")).not.toMatch(/"><b/);
  });

  it("open the brand's own page in today's admin", () => {
    expect(currentAdmin.cars(ORIGIN)).toBe("https://c.example.test/admin");
    expect(currentAdmin.cars(ORIGIN, "lumora-qy")).toBe(
      "https://c.example.test/admin?brand=lumora-qy",
    );
  });
});

describe("the market in the top bar", () => {
  const { cars } = CarsAnswer.parse(
    answerCatalogue("normal", "admin_catalogue_cars", {}, "superadmin").body,
  );
  const links = answerCatalogue("normal", "admin_catalogue_links", {}, "superadmin")
    .body as CarLink[];
  const elsewhere = CARS_ELSEWHERE as unknown as Record<string, UsageRow[]>;
  const from: Sources = {
    cars,
    links,
    market: null,
    origin: ORIGIN,
    usage: elsewhere.admin_analytics_period_totals ?? [],
    health: {
      checks: (CARS_ELSEWHERE.admin_ops_uptime ?? []) as unknown as Health["checks"],
      failing: (CARS_ELSEWHERE.admin_ops_failing_streaks ?? []) as unknown as Health["failing"],
    },
    clients: [{ id: "c1", name: "Fixture Motors", brandKeys: ["kestrane"] }],
  };
  const one = (sources: Partial<Sources>, name = "Vela 3") => {
    const car = buildCatalogue({ ...from, ...sources }).find((c) => c.name === name);
    if (!car) throw new Error(`no ${name}`);
    return car;
  };

  it("filters the cars, their prices, links and figures together", () => {
    const all = one({});
    expect(all.sides.map((s) => s.market)).toEqual(["QX", "QY"]);
    expect(all.prices).toEqual(["QXD 129,900", "QYD 88,000.50"]);
    expect([all.used, all.opens]).toEqual([912, 5060]);

    const qy = buildCatalogue({ ...from, market: "QY" });
    expect(qy.map((c) => c.name)).toEqual(["Vela 3"]);
    expect(qy[0]).toMatchObject({
      prices: ["QYD 88,000.50"],
      used: 12,
      needs: ["client", "broken"],
    });
    expect(qy[0]?.sides.map((s) => s.href)).toEqual([
      "https://c.example.test/Lumoraqy/Lumora%20qyvela_3/",
    ]);
    expect(buildCatalogue({ ...from, market: "QX" }).map((c) => c.name)).toEqual(["K 9", "Vela 3"]);
  });

  it("shows every car when the markets couldn't be read", () => {
    expect(buildCatalogue({ ...from, links: null, market: "QY" })).toHaveLength(cars.length);
  });

  it("never shows what isn't known as 0, as missing, or as working", () => {
    const car = one({ usage: null, health: null, clients: null });
    expect([car.used, car.opens, car.clients]).toEqual([null, null, null]);
    expect(car.needs).toEqual([]);
    expect(healthOf(car.sides)).toBeNull();
    // Known, and nobody opened it.
    expect(one({}, "Orin Hybrid").used).toBe(0);
    expect(one({}, "Orin Hybrid").sides[0]?.health).toBe("unchecked");
  });

  it("orders brands and cars by use, name or work left", () => {
    const list = buildCatalogue(from);
    const order = (sort: Sort) => groupByBrand(list, sort).map((g) => g.name);
    expect(order("used")).toEqual(["Lumora", "Kestrane"]);
    expect(order("name")).toEqual(["Kestrane", "Lumora"]);
    expect(groupByBrand(list, "work")[0]?.cars.at(-1)?.name).toBe("Vela 3");
  });

  it("links on only to areas that are open, with today's brand in the address", () => {
    const vela = [one({})];
    const hrefs = (...areas: StaffArea[]) => goTo(vela, new Set(areas)).map((l) => l.href);
    expect(hrefs()).toEqual(["/catalogue?view=links&brand=lumora"]);
    expect(hrefs("analytics", "clients", "leads", "changes")).toEqual([
      "/clients",
      "/analytics?brand=lumora",
      "/analytics?brand=lumora-qy",
      "/leads",
      "/leads?tab=older&brand=lumora",
      "/leads?tab=older&brand=lumora-qy",
      "/catalogue?view=links&brand=lumora",
      "/changes?area=catalogue",
    ]);
    expect(goTo([one({}, "K 9")], new Set(["clients"]))[0]).toMatchObject({
      note: "Fixture Motors",
      href: "/clients?client=c1",
    });
  });

  it("one car says what the list says, in its own markets only", () => {
    const record = CarAnswer.parse(
      answerCatalogue("normal", "admin_catalogue_car", { p_model_id: VELA }, "ops").body,
    );
    const listed = cars.find((c) => c.id === VELA);
    expect(asListed(record)).toMatchObject({
      trims: listed?.trims,
      prices_from: listed?.prices_from,
    });
    const inQy = inItsMarkets(record, one({ market: "QY" }));
    expect(inQy.markets.map((m) => m.market_code)).toEqual(["QY"]);
    expect(inQy.trims.flatMap((t) => t.prices.map((p) => p.market_code))).toEqual(["QY", "QY"]);
    expect(inItsMarkets(record, undefined)).toBe(record);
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
    expect(priceWords(undefined, "QXD")).toBe("No price yet");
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
      { lightings: 2, defaults: null, ui: [], interactions: {}, dayNight: 1, interactionBase: "x" },
    ])
      expect(readSettings(document)).toMatchObject({ ui: {}, lightings: [], interactions: [] });
    const read = readSettings({
      lightings: [{ label: "Outdoor" }, 5],
      ui: {
        showPrice: "yes",
        dragSensitivity: 21,
        fonts: { trim: "Old Font", ui: { weight: 600 } },
      },
      interactions: [
        { id: "a", label: "Doors", totalFrames: "x", visibleRange: [1], positions: [{ x: 5 }, 7] },
      ],
    });
    expect(read.lightings).toEqual([{ label: "Outdoor" }]);
    expect(read.ui.dragSensitivity).toBe(21);
    expect(read.ui.fonts.trim?.family).toBe("Old Font");
    expect(read.ui.fonts.ui?.weight).toBe(600);
    expect(read.interactions[0]).toMatchObject({ label: "Doors", positions: [{ x: 5 }] });
    expect(read.interactions[0]?.totalFrames).toBeUndefined();
  });

  it("a switch nobody set is what the configurator makes of it", () => {
    const { ui } = readSettings({ ui: { showPrice: false } });
    expect(isShown(ui, "showPrice")).toBe(false);
    expect(isShown(ui, "showTestDrive")).toBe(true);
    expect(isShown(ui, "showShare")).toBe(false);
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
