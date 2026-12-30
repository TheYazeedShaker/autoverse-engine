import { describe, expect, it, vi } from "vitest";
import { answerBrochures, OPEN_LIST } from "../../e2e/fake-stack/brochures.mjs";
import { answerCatalogue, CARS_ELSEWHERE } from "../../e2e/fake-stack/catalogue.mjs";
import type { StaffArea } from "../../lib/auth/roles";
import type { BrochureRow } from "../../lib/brochures/read";
import { brochuresOf } from "./brochures";
import { configuratorOrigin, configuratorUrl, currentAdmin, websiteCode } from "./configurator";
import { countedUse, groupByBrand, healthOf, leftOut, picturesToMake, type Sort } from "./groups";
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
import {
  CarAnswer,
  CarsAnswer,
  readCar,
  readCars,
  readSides,
  type CarLink,
  type CarSides,
} from "./read";
import { differences, isShown, readSettings } from "./settings";
import { idWords, money, pricesFrom, priceWords, sourced, statWords } from "./words";

vi.mock("server-only", () => ({}));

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
    ).toEqual({
      view: "cars",
      brand: null,
      car: null,
      tab: "overview",
      need: null,
      q: "",
      side: null,
    });
  });

  it("writes what it reads", () => {
    expect(carsHref({})).toBe("/catalogue");
    for (const query of [
      { view: "links", brand: "lumora" },
      { view: "brands" },
      { need: "price", q: "Two Words & more" },
      { car: VELA, tab: "specs" },
      { car: VELA, tab: "setup", side: "QY" },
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
    sides: (
      answerCatalogue("normal", "admin_catalogue_sides", {}, "ops").body as { cars: CarSides[] }
    ).cars,
    market: null,
    origin: ORIGIN,
    usage: elsewhere.admin_analytics_period_totals ?? [],
    health: {
      checks: (CARS_ELSEWHERE.admin_ops_uptime ?? []) as unknown as Health["checks"],
      failing: (CARS_ELSEWHERE.admin_ops_failing_streaks ?? []) as unknown as Health["failing"],
    },
    clients: [{ id: "c1", name: "Fixture Motors", brandKeys: ["kestrane"] }],
    pictures: null,
  };
  const one = (sources: Partial<Sources>, name = "Vela 3") => {
    const car = buildCatalogue({ ...from, ...sources }).find((c) => c.name === name);
    if (!car) throw new Error(`no ${name}`);
    return car;
  };

  it("counts a configurator that serves two markets once, and in neither market's totals", () => {
    const links = answerCatalogue("shared", "admin_catalogue_links", {}, "superadmin")
      .body as typeof from.links;
    const every = buildCatalogue({ ...from, links });
    expect(every.find((c) => c.name === "K 9")?.sides.map((s) => s.markets)).toEqual([
      ["QX", "QY"],
    ]);
    expect(countedUse(every)).toBe(952);
    expect(leftOut(every)).toBeNull();
    const qy = buildCatalogue({ ...from, links, market: "QY" });
    expect(qy.map((c) => [c.name, c.used, c.sides[0]?.marketName])).toEqual([
      ["K 9", 40, "QX and QY"],
      ["Vela 3", 12, "QY"],
    ]);
    expect([countedUse(qy), leftOut(qy)]).toEqual([12, { cars: 1, visits: 40 }]);
    expect(groupByBrand(qy, "name").map((g) => g.used)).toEqual([null, 12]);
  });

  it("finds each side's picture, and says what is missing only when it knows", () => {
    expect([one({}).picture, picturesToMake([one({})])]).toEqual([undefined, []]);
    const pictures = new Map([["lumora-qy.car-2.webp", "v1"]]);
    const car = one({ pictures });
    // The main side has none, so the other's stands for the car.
    expect(car.picture).toBe("/catalogue/picture?brand=lumora-qy&model=car-2&v=v1");
    expect(picturesToMake([car])).toEqual([{ brandKey: "lumora", modelKey: "car-2" }]);
    expect(picturesToMake([car], true)).toEqual([{ brandKey: "lumora-qy", modelKey: "car-2" }]);
    expect(one({ pictures, market: "QX" }).picture).toBeNull();
    // In no configurator: nothing to make, and the frame the others have.
    expect([
      one({ pictures }, "Orin Electric").picture,
      picturesToMake([one({ pictures }, "Orin Electric")]),
    ]).toEqual([null, []]);
  });

  it("filters the cars, their prices, links and figures together", () => {
    const all = one({});
    expect(all.sides.map((s) => s.markets)).toEqual([["QX"], ["QY"]]);
    expect(all.prices.map((p) => p.text)).toEqual(["QXD 129,900", "QYD 88,000.50"]);
    expect([all.used, all.opens]).toEqual([912, 5060]);

    const qy = buildCatalogue({ ...from, market: "QY" });
    expect(qy.map((c) => c.name)).toEqual(["Vela 3"]);
    expect(qy[0]).toMatchObject({
      prices: [{ text: "QYD 88,000.50", official: true }],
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
    const hrefs = (...areas: StaffArea[]) => goTo(vela, new Set(areas), "brand").map((l) => l.href);
    expect(hrefs()).toEqual(["/catalogue?view=links&brand=lumora"]);
    expect(hrefs("analytics", "clients", "leads", "changes")).toEqual([
      "/clients",
      "/analytics?brand=lumora",
      "/leads?brand=lumora",
      "/catalogue?view=links&brand=lumora",
      "/changes?area=catalogue",
    ]);
    expect(goTo([one({}, "K 9")], new Set(["clients"]), "car")[0]).toMatchObject({
      note: "Fixture Motors",
      href: "/clients?client=c1",
    });
  });

  it("knows which prices aren't official, and where the showroom has a car", () => {
    expect(one({}, "Orin Electric")).toMatchObject({
      prices: [{ text: "QXD 91,000", official: false }],
      needs: expect.arrayContaining(["unofficial"]) as unknown,
      showroom: [],
    });
    expect(one({}, "Orin Electric").needs).not.toContain("price");
    expect(one({}).needs).not.toContain("unofficial");
    expect(one({})).toMatchObject({ colours: 3, interiors: 1, showroom: ["QX"] });
    expect(one({}, "K 9").showroom).toBeNull();
    expect(one({ sides: null }).showroom).toBeNull();
  });

  it("one car has one link to Analytics, by its own id", () => {
    expect(goTo([one({})], new Set(["analytics"]), "car")[0]?.href).toBe(`/analytics?car=${VELA}`);
  });

  it("a car's brochures are the Brochures page's, and an unasked site is never a no", () => {
    const { body } = answerBrochures("normal", {}, true);
    const rows = body as BrochureRow[];
    const of = (name: string, open: Parameters<typeof brochuresOf>[2], market: string | null) =>
      brochuresOf(
        cars.find((c) => c.name_en === name),
        rows,
        open,
        links,
        market,
      );
    expect(of("Vela 3", OPEN_LIST.brochures, null)).toEqual([
      { marketName: "QY", state: "work", newVersion: false, sure: true },
      { marketName: "QX", state: "published", newVersion: false, sure: true },
    ]);
    expect(of("Vela 3", OPEN_LIST.brochures, "QY").map((b) => b.marketName)).toEqual(["QY"]);
    // The site draws it from its own files, and a new version is started.
    expect(of("K 9", OPEN_LIST.brochures, "QX")).toEqual([
      { marketName: "QX", state: "published", newVersion: true, sure: true },
    ]);
    for (const open of ["not_connected", null] as const)
      expect(of("Orin Hybrid", open, null)).toEqual([
        { marketName: null, state: "none", newVersion: false, sure: false },
      ]);
    expect(brochuresOf(undefined, rows, [], links, null)).toEqual([]);
  });

  it("one car says what the list says, in its own markets only", () => {
    const record = CarAnswer.parse(
      answerCatalogue("normal", "admin_catalogue_car", { p_model_id: VELA }, "ops").body,
    );
    const listed = cars.find((c) => c.id === VELA);
    expect(asListed(record)).toMatchObject({
      trims: listed?.trims,
      colours: listed?.colours,
      interiors: listed?.interiors,
      prices_from: listed?.prices_from,
    });
    const inQy = inItsMarkets(record, one({ market: "QY" }), "QY");
    expect(inQy.markets.map((m) => m.market_code)).toEqual(["QY"]);
    expect(inQy.trims.flatMap((t) => t.prices.map((p) => p.market_code))).toEqual(["QY", "QY"]);
    expect(inItsMarkets(record, undefined, null)).toBe(record);
  });
});

describe("the words", () => {
  it("writes money with its currency, and decimals only when there are some", () => {
    expect(money(129900, "QXD")).toBe("QXD 129,900");
    expect(money(88000.5, "QYD")).toBe("QYD 88,000.50");
    const prices = [
      { market_code: "QX", currency: "QXD", amount: 3, is_official: true },
      { market_code: "QX", currency: "QXD", amount: 1, is_official: false },
      { market_code: "QY", currency: "QYD", amount: 2, is_official: false },
    ];
    // The official one stands alone, even when the other is lower.
    expect(pricesFrom(prices, null)).toEqual([
      { text: "QXD 3", official: true },
      { text: "QYD 2", official: false },
    ]);
    expect(pricesFrom(prices, "QY")).toEqual([{ text: "QYD 2", official: false }]);
    expect(pricesFrom([], null)).toEqual([]);
  });

  it("says where a price was seen, and links only to https", () => {
    const price = { market_code: "QX", amount: 5, on_request: false, is_official: false };
    expect(
      sourced(
        { ...price, source_url: "https://www.a.example.test/x", seen_on: "2026-12-20" },
        "QXD",
      ),
    ).toEqual({
      text: "QXD 5",
      official: false,
      source: { href: "https://www.a.example.test/x", host: "a.example.test", seen: "20 Dec 2026" },
    });
    expect(sourced({ ...price, source_url: null, seen_on: null }, "QXD")?.source).toBeNull();
    expect(sourced(undefined, "QXD")).toBeNull();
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

  it("tells two markets apart, and only by what both have", () => {
    expect(differences({ same: "1", other: "2", only: "3" }, { same: "1", other: "4" })).toEqual([
      { what: "other", a: "2", b: "4" },
    ]);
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

  it("a read the database doesn't have yet is missing, never an empty answer", async () => {
    const gone = client({ data: null, error: { code: "PGRST202" } });
    expect(await readSides(gone, VELA, vi.fn())).toEqual({ kind: "missing" });
    const { body } = answerCatalogue(
      "normal",
      "admin_catalogue_sides",
      { p_model_id: VELA },
      "ops",
    );
    expect(await readSides(client({ data: body, error: null }), VELA, vi.fn())).toMatchObject({
      kind: "ok",
    });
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
