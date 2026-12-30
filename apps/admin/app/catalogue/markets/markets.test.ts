// Changing a car's and a brand's markets: the panel's lines, what may be sent, and the server action called
// directly (it is a POST anyone can send), against the contract fake with admin-mutate's own handler behind it.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type {
  BrandMarkets as EngineBrandMarkets,
  CarMarkets as EngineCarMarkets,
} from "../../../../../packages/engine-core/src/database.market-reads.types";
import { brandId, configuratorId } from "../../../e2e/fake-stack/markets.mjs";
import { staffEmail } from "../../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../../e2e/fake-stack/role-matrix.mjs";
import { ROLE_ORDER } from "../../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../../e2e/fake-stack/server.mjs";
import * as session from "../../../e2e/fake-stack/session";
import { readBrandMarkets, readCarMarkets, type BrandMarkets, type CarMarkets } from "../read";
import { MarketRequest, toMutate } from "./contract";
import { marketsCopy as copy, marketsFailure } from "./copy";
import { COUNTRIES } from "./countries";
import { NONE } from "./none";
import { carMarketsView } from "./view";

const next = vi.hoisted(() => ({ jar: new Map<string, string>(), flag: true }));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath,
  // The brochure site's list is kept ten minutes; here it is asked each time.
  unstable_cache: (read: unknown) => read,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (next.jar.has(name) ? { name, value: next.jar.get(name) } : undefined),
    set: (name: string, value: string) => void next.jar.set(name, value),
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));
vi.mock("../../../lib/flags", async (original) => ({
  ...(await original<typeof import("../../../lib/flags")>()),
  isFlagEnabled: async (flag: string) => flag === "admin_car_markets" && next.flag,
}));
const { runMarketAction } = await import("./actions");

const K9 = "ca400000-0000-4000-8000-000000000001";
const [KESTRANE, OWN] = [brandId("Kestrane"), configuratorId(0)];
const add = (market: string, configurator_id: string | null = OWN) => ({
  action: "add_car_market",
  input: { model_id: K9, market, configurator_id },
});
const remove = (market: string, expected_configurator_id: string | null = OWN) => ({
  action: "remove_car_market",
  input: { model_id: K9, market, expected_configurator_id },
});

const answer: CarMarkets = {
  model_id: K9,
  brand_id: KESTRANE,
  markets: [
    { market_code: "QX", configurator_id: "a", kept_by: ["own_market"] },
    { market_code: "QY", configurator_id: "a", kept_by: [] },
    { market_code: "QZ", configurator_id: null, kept_by: ["prices"] },
  ],
  configurators: [
    { id: "a", brand_key: "k", model_key: "one", is_main: true, own_market: "QX" },
    { id: "b", brand_key: "k-qw", model_key: "one", is_main: false, own_market: "QW" },
  ],
  brand_markets: ["QV", "QW", "QX", "QY", "QZ"],
};

describe("the panel", () => {
  it("says what serves each market and what keeps it", () => {
    const view = carMarketsView(answer, { kind: "ok", markets: ["QY"] });
    expect(view.lines.map((l) => [l.market, l.serves, l.keeps, l.choices.length])).toEqual([
      ["QX", copy.itsOwn, [copy.car.keeps.own_market], 1],
      // A brochure only the brochure site knows keeps it too.
      ["QY", "The same configurator as QX", [copy.car.keeps.brochure], 3],
      ["QZ", copy.none, [copy.car.keeps.prices], 3],
    ]);
    expect(view.siteAsked).toBe(true);
    expect(carMarketsView(answer, { kind: "unknown" })).toMatchObject({ siteAsked: false });
  });

  it("offers the brand's other markets, and only the market's own configurator where there is one", () => {
    const { free, busy } = carMarketsView(answer, { kind: "not_connected" });
    expect(free.map((f) => [f.market, f.fixed, f.choices.map((c) => c.value)])).toEqual([
      ["QV", false, ["a", "b", NONE]],
      ["QW", true, ["b"]],
    ]);
    expect(busy).toEqual({ a: ["QX", "QY"] });
  });
});

describe("the request", () => {
  it("has every key it needs, and nothing else", () => {
    expect(MarketRequest.safeParse(add("QY", null)).success).toBe(true);
    for (const bad of [
      { action: "add_car_market", input: { model_id: K9, market: "QY" } },
      { ...add("QY"), input: { ...add("QY").input, added_by: OWN } },
      add("qy"),
      { action: "soft_delete", input: { entity: "brand", id: K9 } },
      { action: "add_brand_market", input: { brand_id: K9, market: "ZZ", language: "en" } },
      { action: "add_brand_market", input: { brand_id: K9, market: "toString", language: "en" } },
    ])
      expect(MarketRequest.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  it("gives a brand's market the country's own money", () => {
    const input = { brand_id: K9, market: "SA", language: "ar" as const };
    expect(toMutate({ action: "add_brand_market", input })).toEqual({
      brand_id: K9,
      market: "SA",
      currency: "SAR",
      locale: "ar-SA",
    });
    for (const [code, money] of Object.entries(COUNTRIES)) {
      expect(new Intl.DisplayNames(["en"], { type: "region" }).of(code), code).not.toBe(code);
      expect(money).toMatch(/^[A-Z]{3}$/);
    }
  });
});

describe("the action", () => {
  let stack: FakeStack;
  let site: Server;
  let url: string;
  let cookieName: string;
  let onSite: { status: number; list: unknown[] };
  const saved = { ...process.env };
  const signedIn = async (email: string) => {
    next.jar = await session.signInWithTotp(url, email, cookieName);
  };
  const called = () => stack.state.log.some((r) => r.path === "/functions/v1/admin-mutate");
  const log = vi.fn();
  const markets = async () => {
    const jar = await session.signInWithTotp(url, staffEmail("read_only"));
    const read = await readCarMarkets(session.sessionClient(url, jar), K9, log);
    if (read.kind !== "ok") throw new Error(read.kind);
    return read.data.markets.map((m) => [m.market_code, m.configurator_id]);
  };

  beforeAll(async () => {
    stack = createFakeStack();
    url = await stack.listen(0);
    cookieName = session.defaultCookieName(url);
    site = createServer((_req, res) => {
      res.writeHead(onSite.status, { "content-type": "application/json" });
      res.end(JSON.stringify({ list: 1, brochures: onSite.list }));
    });
    await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
    process.env.SUPABASE_URL = url;
    process.env.SUPABASE_ANON_KEY = session.ANON_KEY;
    process.env.ADMIN_SHOWCASE_URL = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    process.env = saved;
    site.close();
    await stack.close();
  });
  beforeEach(async () => {
    await session.control(url, "reset");
    next.jar = new Map();
    next.flag = true;
    onSite = { status: 200, list: [] };
    revalidatePath.mockClear();
    for (const stream of ["log", "warn", "error"] as const)
      vi.spyOn(console, stream).mockImplementation(() => {});
  });

  it("adds, changes and removes a market, and reads the page again each time", async () => {
    await signedIn(staffEmail("ops"));
    expect(await runMarketAction(add("QY"))).toEqual({ kind: "done" });
    expect(await markets()).toEqual([
      ["QX", OWN],
      ["QY", OWN],
    ]);
    const change = {
      action: "set_car_market_configurator",
      input: {
        model_id: K9,
        market: "QY",
        expected_configurator_id: OWN,
        configurator_id: null,
      },
    };
    expect(await runMarketAction(change)).toEqual({ kind: "done" });
    // The same again: what this person saw isn't there any more.
    expect(await runMarketAction(change)).toEqual({
      kind: "refused",
      message: "Somebody else changed this first: look at it again.",
    });
    expect(await runMarketAction(remove("QY", null))).toEqual({ kind: "done" });
    expect(await markets()).toEqual([["QX", OWN]]);
    expect(revalidatePath.mock.calls).toEqual(Array(4).fill(["/catalogue"]));
  });

  it("sends a brand's market back with the time exactly as it was read", async () => {
    await signedIn(staffEmail("superadmin"));
    const brand = { brand_id: KESTRANE, market: "SA" };
    expect(
      await runMarketAction({ action: "add_brand_market", input: { ...brand, language: "en" } }),
    ).toEqual({ kind: "done" });
    const jar = await session.signInWithTotp(url, staffEmail("read_only"));
    const read = await readBrandMarkets(session.sessionClient(url, jar), KESTRANE, log);
    const added = read.kind === "ok" && read.data.markets.find((m) => m.market_code === "SA");
    if (!added) throw new Error("not added");
    expect(added).toMatchObject({ currency: "SAR", locale: "en-SA", kept_by: [] });
    expect(
      await runMarketAction({
        action: "remove_brand_market",
        input: { ...brand, expected_updated_at: added.updated_at },
      }),
    ).toEqual({ kind: "done" });
  });

  it.each(ROLE_ORDER)("%s: may, or may not, as the role table says", async (role) => {
    await signedIn(staffEmail(role));
    const may = mayAccess(readRoleMatrix(), role, "catalogue", "w");
    expect(await runMarketAction(add("QY"))).toEqual(
      may ? { kind: "done" } : { kind: "refused", message: marketsFailure.notAllowed },
    );
    expect(called()).toBe(may);
  });

  it("sends nothing while switched off, or for a request that isn't one of its own", async () => {
    await signedIn(staffEmail("superadmin"));
    expect(await runMarketAction({ action: "soft_delete", input: { id: K9 } })).toEqual({
      kind: "refused",
      message: marketsFailure.invalid,
    });
    next.flag = false;
    expect(await runMarketAction(add("QY"))).toEqual({
      kind: "refused",
      message: marketsFailure.pageOff,
    });
    expect(called()).toBe(false);
  });

  it("asks the brochure site before a market goes, and leaves it when the site has one or can't say", async () => {
    await signedIn(staffEmail("ops"));
    await runMarketAction(add("QY"));
    stack.state.log.length = 0;
    onSite.list = [
      { brand: "kestrane-qy", model: "car-1", market: "QY", address: "/brands/kestrane-qy/car-1" },
    ];
    expect(await runMarketAction(remove("QY"))).toEqual({
      kind: "refused",
      message: marketsFailure.onSite,
    });
    onSite.status = 500;
    expect(await runMarketAction(remove("QY"))).toEqual({
      kind: "refused",
      message: marketsFailure.siteUnknown,
    });
    expect(called()).toBe(false);
  });

  it("says when it isn't there yet, and when nobody knows whether it was saved", async () => {
    await signedIn(staffEmail("ops"));
    await session.control(url, "admin-mutate", { mode: "missing" });
    expect(await runMarketAction(add("QY"))).toEqual({
      kind: "refused",
      message: marketsFailure.notReady,
    });
    await session.control(url, "admin-mutate", { mode: "drop" });
    expect(await runMarketAction(add("QY"))).toEqual({
      kind: "unconfirmed",
      message: marketsFailure.unconfirmed,
    });
  });
});

it("the reads have the database's shape", () => {
  expectTypeOf<CarMarkets>().toEqualTypeOf<EngineCarMarkets>();
  expectTypeOf<BrandMarkets>().toEqualTypeOf<EngineBrandMarkets>();
});
