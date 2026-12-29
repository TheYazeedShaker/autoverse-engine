import { afterEach, describe, expect, it, vi } from "vitest";
import { answerLive, LIVE_SECRET } from "../../e2e/fake-stack/live-facts.mjs";
import { buildLists, buildWhere, stateOf, type OpensRow } from "../../app/distribution/model";
import { parseWhereQuery, whereHref } from "../../app/distribution/query";
import { buildPictures, byBrand } from "../../app/protection/model";
import { parseProtectionQuery, protectionHref } from "../../app/protection/query";
import type { CarLink, ListedCar } from "../../app/catalogue/read";
import { liveConfig, readLive, type LiveProtection, type LiveSites } from "./read";
import { buildSides } from "./sides";

vi.mock("server-only", () => ({}));

const AUTH = `Bearer ${LIVE_SECRET}`;
const lists = answerLive("normal", AUTH, "sites").body.sites as LiveSites;
const pictures = answerLive("normal", AUTH, "protection").body.protection as LiveProtection;

const car = (id: string, name_en: string, brand_slug: string) =>
  ({ id, name_en, brand_slug, brand_name: brand_slug.toUpperCase() }) as ListedCar;
const link = (model_id: string, market_code: string | null, brand_key: string, model_key: string) =>
  ({ model_id, market_code, brand_key, model_key, brand_name: "", model_name: "" }) as CarLink;
const CARS = [
  car("k9", "K 9", "kestrane"),
  car("vela", "Vela 3", "lumora"),
  car("new", "New", "lumora"),
];
const LINKS = [
  link("k9", "QX", "kestrane", "car-1"),
  link("vela", "QX", "lumora", "car-2"),
  link("vela", "QY", "lumora-qy", "car-2"),
];
const row = (brand_id: string, model_id: string, top_sites: Record<string, number>): OpensRow => ({
  brand_id,
  model_id,
  top_sites,
});
const OPENS = [
  row("kestrane", "car-1", { "www.kestrane.example.test": 10, "shared.example.test": 5 }),
  row("lumora", "car-2", { "shared.example.test": 20, "direct / unknown": 7, other: 3 }),
  row("lumora-qy", "car-2", { "shared.example.test": 1 }),
  row("gone", "car-9", { "shared.example.test": 1000 }),
];
const all = buildSides(CARS, LINKS, null);

describe("the cars, a row for each market", () => {
  it("lists a car once in each of its markets, and leaves out one the configurator doesn't have", () => {
    expect(all.map((s) => [s.car, s.market])).toEqual([
      ["K 9", "QX"],
      ["Vela 3", "QX"],
      ["Vela 3", "QY"],
    ]);
    expect(buildSides(CARS, LINKS, "QY").map((s) => s.key)).toEqual(["lumora-qy/car-2"]);
  });
});

describe("where it's shown", () => {
  it("adds up each website over the cars shown, and names the opens that have none", () => {
    const where = buildWhere(all, OPENS, lists);
    expect(where.websites.map((w) => [w.host, w.opens, w.cars, w.state])).toEqual([
      ["shared.example.test", 26, 2, "new"],
      ["www.kestrane.example.test", 10, 1, "allowed"],
    ]);
    expect([where.notNamed, where.tooMany]).toEqual([7, 3]);
    expect(where.cars.map((c) => c.opens)).toEqual([15, 20, 1]);
  });

  it("counts only the chosen market's cars", () => {
    const where = buildWhere(buildSides(CARS, LINKS, "QY"), OPENS, lists);
    expect(where.websites.map((w) => [w.host, w.opens])).toEqual([["shared.example.test", 1]]);
    expect([where.notNamed, where.tooMany]).toEqual([0, 0]);
  });

  it("says no state when the lists couldn't be read", () => {
    expect(buildWhere(all, OPENS, null).websites.every((w) => w.state === null)).toBe(true);
  });

  it("decides a state as today's server does: subdomains too, and blocked before allowed", () => {
    expect(stateOf("www.copycat.example.test", lists)).toBe("blocked");
    expect(stateOf("notcopycat.example.test", lists)).toBe("new");
    expect(stateOf("studio.example.test", lists)).toBe("ours");
    const both = { ...lists, blocked: ["shop.lumora.example.test"] };
    expect(stateOf("shop.lumora.example.test", both)).toBe("blocked");
    expect(stateOf("www.lumora.example.test", both)).toBe("allowed");
  });

  it("lists every listed website and every one turned away, the newest try first", () => {
    const rows = buildLists(lists);
    expect(rows[0]).toMatchObject({
      host: "www.copycat.example.test",
      state: "blocked",
      tries: 474,
    });
    expect(rows[1]).toMatchObject({ host: "passing.example.test", state: "new", tries: 1 });
    expect(rows.map((r) => r.host)).toContain("worse.example.test");
    expect(rows).toHaveLength(6);
  });
});

describe("protection", () => {
  it("keeps each market's pictures apart", () => {
    const rows = buildPictures(all, pictures);
    expect(rows.map((r) => [r.key, r.state, r.reason, r.keyVersion])).toEqual([
      ["kestrane/car-1", "protected", null, 1],
      ["lumora/car-2", "protected", null, 2],
      ["lumora-qy/car-2", "not", "failed", 1],
    ]);
    expect(byBrand(rows).map((b) => [b.name, b.marketName, b.protected, b.all, b.since])).toEqual([
      ["LUMORA", expect.any(String), 0, 1, null],
      ["KESTRANE", expect.any(String), 1, 1, "2026-11-30T10:00:00.000Z"],
      ["LUMORA", expect.any(String), 1, 1, "2026-11-30T10:00:00.000Z"],
    ]);
  });

  it("never calls a car that server doesn't have unprotected", () => {
    const [first] = buildPictures(all, { ...pictures, cars: [] });
    expect(first).toMatchObject({ state: "unknown", keyVersion: null });
  });
});

describe("the addresses", () => {
  it("keep what they know and drop the rest", () => {
    expect(parseWhereQuery({ view: "x", show: "y", brand: "A B", car: "1" })).toEqual({
      view: "websites",
      show: null,
      brand: null,
      car: null,
    });
    const id = "ca400000-0000-4000-8000-000000000002";
    expect(parseWhereQuery({ car: id }).view).toBe("cars");
    expect(whereHref({ view: "cars", brand: "lumora" })).toBe(
      "/distribution?view=cars&brand=lumora",
    );
    expect(parseProtectionQuery({ view: "cars", show: "no", brand: "lumora" })).toEqual({
      view: "cars",
      show: "no",
      brand: "lumora",
    });
    expect(protectionHref({})).toBe("/protection");
  });
});

describe("asking today's server", () => {
  afterEach(() => vi.unstubAllGlobals());
  const config = { origin: "https://configurator.example.test", secret: LIVE_SECRET };
  const answers = (status: number, body: unknown) => {
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json(body, { status }),
    );
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  };

  it("needs both settings, and an https address except on the tests' own machine", () => {
    const env = (more: Record<string, string>) => ({ ...more }) as unknown as NodeJS.ProcessEnv;
    const ADMIN_CONFIGURATOR_URL = "https://configurator.example.test/";
    expect(liveConfig(env({ ADMIN_CONFIGURATOR_URL }))).toBeNull();
    expect(liveConfig(env({ ADMIN_CONFIGURATOR_URL, ADMIN_SERVER_SECRET: "short" }))).toBeNull();
    expect(liveConfig(env({ ADMIN_SERVER_SECRET: LIVE_SECRET }))).toBeNull();
    expect(
      liveConfig(
        env({ ADMIN_CONFIGURATOR_URL: "http://plain.test", ADMIN_SERVER_SECRET: LIVE_SECRET }),
      ),
    ).toBeNull();
    expect(
      liveConfig(
        env({
          ADMIN_CONFIGURATOR_URL,
          ADMIN_SERVER_SECRET: LIVE_SECRET,
          ADMIN_SERVER_HOST: "http://elsewhere.test:1",
        }),
      ),
    ).toEqual(config);
  });

  it("asks for one part, with the secret in the header only", async () => {
    const fetcher = answers(200, answerLive("normal", AUTH, "sites").body);
    expect(await readLive("sites", vi.fn(), config)).toEqual({
      kind: "ok",
      data: expect.anything(),
    });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(`${config.origin}/api/internal/distribution-and-protection?part=sites`);
    expect(init).toMatchObject({ headers: { authorization: AUTH }, redirect: "error" });
  });

  it("a refusal, a wrong shape or no answer is a failure, never an empty list, and logs no secret", async () => {
    const log = vi.fn();
    answers(401, { error: "Not allowed." });
    expect(await readLive("sites", log, config)).toEqual({ kind: "failed" });
    answers(200, { version: 1, sites: { enforced: true } });
    expect(await readLive("sites", log, config)).toEqual({ kind: "failed" });
    vi.stubGlobal("fetch", async () => {
      throw new DOMException(`${LIVE_SECRET}`, "TimeoutError");
    });
    expect(await readLive("protection", log, config)).toEqual({ kind: "failed" });
    expect(log.mock.calls.map((c) => c[2]?.reason)).toEqual(["http_401", "shape", "TimeoutError"]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(LIVE_SECRET);
    expect(await readLive("sites", log, null)).toEqual({ kind: "not_connected" });
  });
});
