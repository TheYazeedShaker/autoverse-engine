// The figures' car ids against the Catalogue: which market a car is in, what a brand or a car in the address
// means, and the links. The reads run with the real client against the contract fake.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { dayCalls, hourCalls, viewOf } from "../../app/analytics/view";
import { namesOf } from "../../app/analytics/words";
import type { StaffMember } from "../auth/decide";
import type { Change } from "../overview/sections";
import { readCarMap } from "./car-map";
import {
  directoryOf,
  EVERYTHING,
  leftOutWords,
  marketsOf,
  scopeOf,
  sharedUse,
  type CarSide,
} from "./directory";
import { catalogueLinks } from "./links";

vi.mock("server-only", () => ({}));

const ID = (n: number) => `ca400000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FXA = { slug: "fxa", name: "Fixture A" };
const side = (
  n: number,
  brandKey: string,
  modelKey: string,
  market: string | null,
  brand: CarSide["brand"] = FXA,
): CarSide => ({
  id: ID(n),
  brandKey,
  modelKey,
  markets: market === null ? [] : [market],
  brandName: brandKey,
  modelName: modelKey,
  brand,
});
// One brand held twice, a car sold in both markets; and a brand whose own cars are in two markets.
const SIDES = [
  side(1, "fxa", "one", "QX"),
  side(1, "fxa-y", "one", "QY"),
  side(2, "fxa", "two", "QX"),
  side(3, "mix", "a", "QX", { slug: "mix", name: "Mix" }),
  side(4, "mix", "b", "QY", { slug: "mix", name: "Mix" }),
  side(5, "bare", "c", null, null),
];
const scope = (more: Partial<typeof EVERYTHING>) => scopeOf(SIDES, { ...EVERYTHING, ...more });

describe("a market", () => {
  const qx = scope({ market: "QX" });

  it("holds the cars sold there, each side by itself", () => {
    expect(SIDES.filter((s) => qx.has(s.brandKey, s.modelKey)).map((s) => s.modelKey)).toEqual([
      "one",
      "two",
      "a",
    ]);
    expect(qx.has("bare", "c")).toBe(false);
  });

  it("holds a car the Catalogue doesn't have when its brand sells only there", () => {
    expect(qx.has("fxa", "unknown")).toBe(true);
    expect(qx.has("mix", "unknown")).toBe(false);
    expect(qx.marketsOf("nobody", "x")).toEqual([]);
  });

  it("knows which brands' own figures it can use", () => {
    expect(["fxa", "fxa-y", "mix", "bare", "nobody"].map(qx.brand)).toEqual([
      "all",
      "none",
      "some",
      "none",
      "none",
    ]);
    expect(scope({}).brand("nobody")).toBe("all");
  });
});

describe("one configurator for two markets", () => {
  const both = { ...side(6, "fxa", "both", null), markets: ["QX", "QY"] };
  const sides = [...SIDES, both];
  const at = (more: Partial<typeof EVERYTHING>) => scopeOf(sides, { ...EVERYTHING, ...more });
  const use = (model_id: string, used: number) => ({ brand_id: "fxa", model_id, used });

  it("is in no single market's totals, in every market's, and named in both", () => {
    for (const market of ["QX", "QY"]) {
      expect(at({ market }).has("fxa", "both")).toBe(false);
      expect(at({ market }).shared("fxa", "both")).toBe(true);
    }
    expect(at({ market: "QZ" }).shared("fxa", "both")).toBe(false);
    expect([at({}).has("fxa", "both"), at({}).shared("fxa", "both")]).toEqual([true, false]);
    expect(at({ market: "QX" }).brand("fxa")).toBe("some");
    // A car nobody knows could now be in either.
    expect(at({ market: "QX" }).has("fxa", "unknown")).toBe(false);
    expect(directoryOf(sides, true).sideMarkets("fxa", "both")).toEqual(["QX", "QY"]);
  });

  it("has its own figures when it is what was asked for", () => {
    const asked = at({ market: "QX", cars: new Set(["fxa/both"]) });
    expect([asked.has("fxa", "both"), asked.shared("fxa", "both")]).toEqual([true, true]);
    expect(hourCalls(asked, sides, null)).toEqual([{ brand: "fxa", model: "both" }]);
    expect(hourCalls(at({ market: "QX", brands: new Set(["fxa"]) }), sides, null)).toEqual([
      { brand: "fxa", model: "one" },
      { brand: "fxa", model: "two" },
    ]);
  });

  it("is counted once in what was left out", () => {
    const rows = [use("one", 5), use("both", 1200), use("two", 1)];
    const left = sharedUse(rows, at({ market: "QY" }));
    expect(left).toEqual({ cars: 1, visits: 1200 });
    expect(leftOutWords(left ?? { cars: 0, visits: 0 })).toBe(
      "Not in these totals: 1,200 visits that used a car sold in several markets from one configurator. A visit doesn't say which market it came from.",
    );
    expect(sharedUse(rows, at({}))).toBeNull();
    expect(sharedUse([use("both", 0)], at({ market: "QY" }))).toBeNull();
  });
});

it("a database that says only the configurator's own market is read as before", () => {
  expect(marketsOf({ market_code: "QX" })).toEqual(["QX"]);
  expect(marketsOf({ market_code: null })).toEqual([]);
  expect(marketsOf({ market_code: "QX", markets: ["QX", "QY"] })).toEqual(["QX", "QY"]);
});

describe("the address", () => {
  const names = namesOf([
    { brand_id: "fxa", model_id: "one", brand_name: "FXA own", model_name: "One" },
  ]);
  const map = { state: "ok" as const, sides: SIDES, cars: [], opens: true };
  const view = (query: { brand?: string; car?: string }, market: string | null = null) =>
    viewOf({ map, market, linked: true }, names, { brand: null, car: null, ...query });

  it("means every side of the Catalogue's brand or car, and one side under a market", () => {
    const brand = view({ brand: "fxa" });
    expect([brand.scope.has("fxa", "two"), brand.scope.has("fxa-y", "one")]).toEqual([true, true]);
    expect(brand.subject).toEqual({ name: "Fixture A", href: "/catalogue?brand=fxa" });
    const car = view({ car: ID(1) }, "QY");
    expect([car.scope.has("fxa", "one"), car.scope.has("fxa-y", "one")]).toEqual([false, true]);
    expect(car.subject).toEqual({ name: "One", href: `/catalogue?car=${ID(1)}` });
  });

  it("still takes the configurator's own ids", () => {
    expect(view({ brand: "fxa-y" }).scope.has("fxa", "one")).toBe(false);
    expect(view({ car: "fxa/two" }).scope.has("fxa", "two")).toBe(true);
  });

  it("says when a car isn't there, and when a market can't be followed", () => {
    expect(view({ car: ID(99) })).toMatchObject({ noSuchCar: true, subject: null });
    const finance = viewOf({ map: { state: "hidden" }, market: "QX", linked: false }, names, {
      brand: null,
      car: null,
    });
    expect(finance).toMatchObject({ everyMarket: "role", scope: { market: null } });
    expect(finance.scope.has("anything", "at all")).toBe(true);
  });

  it("asks the hours for whole brands, and car by car only where a brand is split", () => {
    const known = new Set(["fxa", "fxa-y", "mix"]);
    const calls = (query: { brand?: string; car?: string }, market: string | null = null) =>
      hourCalls(view(query, market).scope, SIDES, known);
    expect(calls({})).toEqual([{}]);
    expect(calls({}, "QX")).toEqual([{ brand: "fxa" }, { brand: "mix", model: "a" }]);
    expect(calls({ brand: "fxa" })).toEqual([{ brand: "fxa" }, { brand: "fxa-y" }]);
    expect(calls({ car: ID(1) }, "QY")).toEqual([{ brand: "fxa-y", model: "one" }]);
    const many = Array.from({ length: 13 }, (_, i) => side(i, `b${i}`, "m", "QX", null));
    expect(hourCalls(scopeOf(many, { ...EVERYTHING, market: "QX" }), many, null)).toBeNull();
  });
});

describe("the days", () => {
  it("are asked car by car for one car, or for a brand sold in two markets, and otherwise not at all", () => {
    const cars = (more: Partial<typeof EVERYTHING>) => dayCalls(scope(more), SIDES);
    expect(cars({})).toEqual([]);
    expect(cars({ market: "QX" })).toEqual([{ brand: "mix" }]);
    expect(cars({ cars: new Set(["fxa/one", "fxa-y/one"]) })).toEqual([
      { brand: "fxa", model: "one" },
      { brand: "fxa-y", model: "one" },
    ]);
    expect(cars({ cars: new Set(["fxa/one", "fxa-y/one"]), market: "QY" })).toEqual([
      { brand: "fxa-y", model: "one" },
    ]);
  });
});

describe("the names' links", () => {
  it("go to the Catalogue, name a brand held twice once, and tell a car's two sides apart", () => {
    const d = directoryOf(SIDES, true);
    expect([d.brandParam("fxa-y"), d.brandParam("nobody")]).toEqual(["fxa", "nobody"]);
    expect([d.sharedBrand("fxa"), d.sharedBrand("mix")]).toEqual(["Fixture A", null]);
    expect([d.sideMarkets("fxa-y", "one"), d.sideMarkets("fxa", "two")]).toEqual([["QY"], []]);
    expect([d.carHref("fxa", "two"), d.brandHref("bare")]).toEqual([
      `/catalogue?car=${ID(2)}`,
      null,
    ]);
    expect(directoryOf(SIDES, false).carHref("fxa", "two")).toBeNull();
  });

  it("are found in a change and at the start of an alert, or not at all", () => {
    const cars = [{ id: ID(1), name: "One", brand: FXA }];
    const links = catalogueLinks({ state: "ok", sides: SIDES, cars, opens: true }, true);
    const change = (more: Partial<Change>) => links.ofChange(more as Change);
    expect(change({ entity_type: "public.models", entity_id: ID(1) })).toBe(
      `/catalogue?car=${ID(1)}`,
    );
    expect(change({ entity_type: "public.models", entity_id: ID(77) })).toBeNull();
    expect(
      change({
        entity_type: "public.option_assignments",
        after: { model_id: ID(1) },
        before: null,
      }),
    ).toBe(`/catalogue?car=${ID(1)}`);
    expect(change({ entity_type: "public.brands", entity_label: "Fixture A" })).toBe(
      "/catalogue?brand=fxa",
    );
    expect(change({ entity_type: "accounts.staff", entity_label: "Fixture A" })).toBeNull();
    expect(links.inTitle("fxa one stopped working")).toEqual({
      name: "fxa one",
      rest: " stopped working",
      href: `/catalogue?car=${ID(1)}`,
    });
    expect(links.inTitle("fxa onerous")?.name).toBe("fxa");
    expect(links.inTitle("Something about fxa one")).toBeNull();
    expect(catalogueLinks({ state: "hidden" }, false).inTitle("fxa one")).toBeNull();
  });
});

describe("the read", () => {
  const COOKIE = "sb-fixture-auth-token";
  const matrix = readRoleMatrix();
  let stack: FakeStack;
  let url: string;
  beforeAll(async () => {
    stack = createFakeStack();
    url = await stack.listen(0);
  });
  afterAll(() => stack.close());
  const read = async (role: string, mode: string) => {
    await session.control(url, "cars", { mode });
    const email = staffEmail(role);
    const jar = await session.signInWithTotp(url, email, COOKIE);
    const staff = { userId: session.account(email).id, role, name: "Fixture" } as StaffMember;
    const from = stack.state.log.length;
    const map = await readCarMap(session.sessionClient(url, jar, COOKIE), staff, vi.fn());
    const asked = stack.state.log.slice(from).some((r) => r.path.includes("admin_catalogue"));
    return { map, asked };
  };

  it.each(ROLE_ORDER)("gives %s the cars only with the catalogue area", async (role) => {
    const { map, asked } = await read(role, "figures");
    const may = mayAccess(matrix, role, "catalogue", "r");
    expect(map.state).toBe(may ? "ok" : "hidden");
    expect(asked).toBe(may);
  });

  it("gives finance the markets and names, from its own area's read, and no page to open", async () => {
    await session.control(url, "analytics", { cars: "normal" });
    const { map, asked } = await read("finance", "figures");
    expect(asked).toBe(false);
    expect(map).toMatchObject({ state: "ok", opens: false, cars: [] });
    const own = await read("ops", "figures");
    const markets = (m: typeof map) =>
      m.state === "ok" && m.sides.map((x) => [x.brandKey, x.modelKey, x.markets, x.brand?.slug]);
    expect(markets(map)).toEqual(markets(own.map));
    // hr reads neither area.
    expect((await read("hr", "figures")).map.state).toBe("hidden");
    await session.control(url, "analytics", { cars: "down" });
    expect((await read("finance", "figures")).map.state).toBe("failed");
    await session.control(url, "analytics", { cars: "missing" });
  });

  it("knows each side's market and brand", async () => {
    const { map } = await read("ops", "figures");
    expect(map.state === "ok" && map.sides[0]).toMatchObject({
      brandKey: "fxa",
      modelKey: "alpha-01",
      markets: ["QX"],
      brand: { slug: "fxa" },
    });
  });

  it.each(["empty", "down", "missing"])("says it failed when the cars are %s", async (mode) => {
    expect((await read("ops", mode)).map.state).toBe("failed");
  });
});
