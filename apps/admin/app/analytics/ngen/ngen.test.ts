import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { NgenAnalytics } from "../../../../../packages/engine-core/src/database.read-rpcs.types";
import { ROLE_ORDER, staffEmail } from "../../../e2e/fake-stack/fixtures.mjs";
import { NGEN_PEOPLE } from "../../../e2e/fake-stack/ngen.mjs";
import { mayAccess, readRoleMatrix } from "../../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../../e2e/fake-stack/server.mjs";
import * as session from "../../../e2e/fake-stack/session";
import type { CarMap } from "../../../lib/cars/car-map";
import {
  allowanceOf,
  daysOf,
  failuresFrom,
  lastsUntil,
  manyFailed,
  moneyOf,
  rankedBy,
  rowsFrom,
  runningOut,
  stepsOf,
  totalsOf,
  type NgenClient,
} from "./figures";
import { ngenCopy } from "./copy";
import { isIn, isShared, placesOf } from "./places";
import { ngenHref, parseNgenQuery } from "./query";
import { readNgen, type NgenAnswer } from "./read";
import { viewOf } from "./view";

type Group = NgenAnswer["groups"][number];
const G = (more: Partial<Group>): Group => ({
  day: "2026-12-24",
  org: "a",
  actor: "p",
  action: "Key visual",
  tool: "key_visual",
  size: "2k",
  car: "Demo SUV",
  wide: null,
  n: 1,
  tokens: 24,
  usd: 0.17,
  plan_usd: 0.07,
  ...more,
});
/** A client's tokens left. */
const having = (left: number) => ({ left });
const C = (more: Partial<NgenClient>): NgenClient => ({
  id: "a",
  name: "Demo",
  internal: false,
  status: "trial",
  ends: null,
  week: 384,
  used: 384,
  ...having(616),
  period_to: "2027-12-21",
  ...more,
});
// The current admin's own cases (NMESIS tests/studio-analytics.test.js), so both count the same.
const RAW: NgenAnswer = {
  days: 30,
  money: true,
  names: true,
  token_usd: 0.025,
  people: { p: "Person" },
  groups: [
    G({ n: 5, tokens: 120, usd: 0.85, plan_usd: 0.35 }),
    G({
      action: "Key visual check",
      tool: "key_visual.check",
      tokens: 0,
      usd: 0.06,
      plan_usd: null,
    }),
    G({ tool: "refine", usd: 0.05, plan_usd: null }),
    G({ action: "Auto Correct", tool: "auto_correct", tokens: 0, usd: 0, plan_usd: null }),
    G({ action: "Auto Correct: fixing", tokens: 0, usd: 0.12, plan_usd: null }),
    G({ action: "Auto Correct: planning the fix", tokens: 0, usd: 0.03, plan_usd: null }),
    G({ tool: null, size: null, wide: 3840, car: null, usd: null, plan_usd: null, tokens: 0 }),
  ],
  failed: [
    { at: "2026-12-24T09:00:00Z", org: "a", actor: "p", action: "Key visual", reason: "quota" },
    {
      at: "2026-12-24T09:00:00Z",
      org: "a",
      actor: "p",
      action: "Key visual check",
      reason: "quota",
    },
    { at: "2026-12-23T09:00:00Z", org: "a", actor: "x", action: "Improve my notes", reason: null },
  ],
  clients: [
    C({}),
    C({
      id: "b",
      name: "Other",
      status: "active",
      week: 0,
      used: 0,
      ...having(5000),
      period_to: "2027-01-13",
    }),
  ],
};
const TODAY = "2026-12-29";

describe("the figures, as the current admin counts them", () => {
  const rows = rowsFrom(RAW);

  it("count a picture once; its steps only add cost, and every cent lands in one place", () => {
    expect(totalsOf(rows, []).pictures).toBe(8);
    expect(stepsOf(rows).map((s) => [s.key, Number(s.usd.toFixed(6))])).toEqual([
      ["make", 0.67],
      ["plan", 0.38],
      ["check", 0.06],
    ]);
    expect(moneyOf(rows, 0.025).cost).toBeCloseTo(1.11, 6);
    expect(rows.map((r) => r.tool)).toEqual([
      "Generate",
      "Generate",
      "Refine",
      "Precision Edit",
      "Precision Edit",
      "Precision Edit",
      "Generate",
    ]);
    expect([rows[6]!.size, rows[6]!.car]).toEqual(["4K", null]);
  });

  it("list a failed picture once, in plain words", () => {
    expect(failuresFrom(RAW).map((f) => [f.tool, f.why])).toEqual([
      ["Generate", "The AI service was busy"],
      ["Precision Edit", null],
    ]);
  });

  it("renew a contract's tokens, never a trial's", () => {
    expect(RAW.clients.map(allowanceOf)).toEqual([
      { has: 1000, used: 384, ...having(616), renewsOn: null },
      { has: 5000, used: 0, ...having(5000), renewsOn: "2027-01-14" },
    ]);
  });

  it("average the cost over the pictures somebody charged for, and have no margin without a price", () => {
    // 6 of the 8 were charged for: an Auto Correct and an old one were not.
    expect(moneyOf(rows, 0.025).each).toBeCloseTo(1.11 / 6, 6);
    expect(moneyOf(rows, 0.025).value).toBeCloseTo(144 * 0.025, 6);
    expect(moneyOf(rows, 0.025).margin).toBe(69);
    expect(moneyOf(rows, null)).toMatchObject({ value: null, margin: null });
  });

  it("put what wasn't recorded last, and fill the days nobody worked with 0", () => {
    expect(rankedBy(rows, (r) => r.car)).toEqual([
      { key: "Demo SUV", pictures: 7 },
      { key: null, pictures: 1 },
    ]);
    const days = daysOf(rows, 7, TODAY);
    expect(days).toHaveLength(7);
    expect([days[0], days[1], days[6]]).toEqual([
      { day: "2026-12-23", pictures: 0 },
      { day: "2026-12-24", pictures: 8 },
      { day: TODAY, pictures: 0 },
    ]);
  });
});

describe("how long tokens last", () => {
  it.each([
    [C({ used: null, left: null }), { kind: "none" }],
    [C({ ...having(0) }), { kind: "empty" }],
    [C({ week: 0 }), { kind: "unused" }],
    [C({ week: 70, ...having(100) }), { kind: "until", day: "2027-01-08", aDay: 10 }],
    [
      C({ week: 70, ...having(1000), status: "active", period_to: "2027-01-13" }),
      { kind: "renews", aDay: 10 },
    ],
  ])("%#", (client, lasts) => expect(lastsUntil(client, TODAY)).toEqual(lasts));

  it("name who runs out within 14 days, the soonest first, and never us or one that stopped", () => {
    const soon = runningOut(
      [
        C({ id: "14", week: 70, ...having(140) }),
        C({ id: "15", week: 70, ...having(150) }),
        C({ id: "gone", ...having(0) }),
        C({ id: "paused", ...having(0), status: "paused" }),
        C({ id: "us", ...having(0), internal: true }),
      ],
      TODAY,
    );
    expect(soon.map((s) => s.client.id)).toEqual(["gone", "14"]);
  });

  it("call it many only from ten, and one in ten", () => {
    const of = (failed: number, failedShare: number) =>
      manyFailed({ ...totalsOf([], []), failed, failedShare });
    expect([of(10, 10), of(9, 50), of(50, 9)]).toEqual([true, false, false]);
  });
});

describe("where it belongs", () => {
  const side = (n: number, brandKey: string, market: string | string[], modelName: string) => ({
    id: `car-${n}`,
    brandKey,
    modelKey: modelName.toLowerCase(),
    markets: [market].flat(),
    brandName: "FXA",
    modelName,
    brand: { slug: "fxa", name: "FXA Cars" },
  });
  const map: CarMap = {
    state: "ok",
    opens: true,
    cars: [],
    sides: [
      side(1, "fxa", "QX", "Alpha"),
      side(1, "fxa-y", "QY", "Alpha"),
      side(2, "fxa", "QX", "Beta"),
      side(3, "fxa", "QX", "Twin"),
      side(4, "fxa-y", "QY", "Twin"),
    ],
  };
  const places = placesOf(map, true, new Map([["a", ["fxa"]]]));

  it("finds a car by either name of its brand, and none when two share it", () => {
    expect(places.carOf("FXA  alpha")).toMatchObject({
      href: "/catalogue?car=car-1",
      markets: ["QX", "QY"],
    });
    expect(places.carOf("FXA Cars Beta").markets).toEqual(["QX"]);
    for (const words of ["FXA Twin", "Nobody's Car"])
      expect(places.carOf(words)).toEqual({ name: words, href: null, markets: [] });
  });

  it("goes by the car, then the client, and never leaves out what nobody knows", () => {
    const of = (client: string, car: string | null) => places.marketsOfRow({ client, car });
    expect(of("a", "FXA Alpha")).toEqual(["QX", "QY"]);
    expect(of("a", null)).toEqual(["QX"]);
    expect(of("b", "Nobody's Car")).toEqual([]);
    expect([
      isShared(["QX", "QY"], "QX"),
      isShared(["QX"], "QX"),
      isShared(["QX", "QY"], null),
    ]).toEqual([true, false, false]);
    expect([isIn([], "QX"), isIn(["QY"], "QX"), isIn(["QY"], null)]).toEqual([true, false, true]);
  });

  it("puts work of several markets in no single market's figures, and says how much", () => {
    const both = side(5, "solo", ["QX", "QY"], "Both");
    const map: CarMap = {
      state: "ok",
      opens: true,
      cars: [],
      sides: [side(2, "fxa", "QX", "Beta"), both],
    };
    const failure = { ...RAW.failed[0]!, action: "Key visual" };
    const answer: NgenAnswer = {
      ...RAW,
      groups: [
        G({ car: "FXA Beta", n: 3 }),
        G({ car: "FXA Both", n: 7 }),
        // Not a known car, so by its client: one works in QX, the other in both.
        G({ car: null, n: 2 }),
        G({ car: null, n: 4, org: "two" }),
      ],
      failed: [
        { ...failure, org: "a" },
        { ...failure, org: "two" },
      ],
      clients: [C({}), C({ id: "two", name: "Two" })],
    };
    const brands = new Map([
      ["a", ["fxa"]],
      ["two", ["fxa", "solo"]],
    ]);
    const at = (market: string | null) => {
      const view = viewOf(answer, {
        client: null,
        places: placesOf(map, true, brands),
        market,
        chosenMarket: market,
        carMap: "ok",
        open: new Set(),
        today: TODAY,
      });
      const apart = view.apart.reduce((n, r) => n + r.pictures, 0);
      return [view.totals.pictures, apart, view.failed.length, view.failedApart];
    };
    expect(at(null)).toEqual([16, 0, 2, 0]);
    expect(at("QX")).toEqual([5, 11, 1, 1]);
    // The same eleven, in no total here either.
    expect(at("QY")).toEqual([0, 11, 0, 1]);
    expect(ngenCopy.market.apart(11, 1)).toBe(
      "Not in these totals: 11 pictures and 1 that didn't finish, of cars or clients in several markets. N-Gen doesn't say which market a picture was for.",
    );
  });

  it("keeps our own work apart, unless it is what was chosen", () => {
    const answer: NgenAnswer = {
      ...RAW,
      groups: [G({ n: 2 }), G({ org: "us", n: 40 })],
      failed: [],
      clients: [C({}), C({ id: "us", name: "Us", internal: true })],
    };
    const view = (client: string | null, market: string | null = null) =>
      viewOf(answer, {
        client,
        places,
        market,
        chosenMarket: market,
        carMap: "ok",
        open: new Set(),
        today: TODAY,
      });
    expect(view(null).totals.pictures).toBe(2);
    expect(view(null).clients.map((c) => c.id)).toEqual(["a"]);
    expect(view("us").totals.pictures).toBe(40);
    expect(view("nobody")).toMatchObject({ unknown: true, chosen: null });
    expect(view(null, "QY")).toMatchObject({ clients: [], rows: [] });
    expect(view(null, "QX").clients).toHaveLength(1);
  });
});

it("the address holds a period, a client's id, and nothing else", () => {
  const id = "00000000-0000-4000-8000-0000000c0001";
  expect(parseNgenQuery({ days: "90", client: id })).toEqual({ days: 90, client: id });
  expect(parseNgenQuery({ days: "31", client: "A Person" })).toEqual({ days: 30, client: null });
  expect(ngenHref({})).toBe("/analytics?tab=ngen");
  expect(ngenHref({ days: 7, client: id })).toBe(`/analytics?tab=ngen&days=7&client=${id}`);
});

describe("the read", () => {
  let stack: FakeStack;
  let url: string;
  beforeAll(async () => {
    stack = createFakeStack();
    url = await stack.listen(0);
  });
  afterAll(() => stack.close());
  beforeEach(() => session.control(url, "reset"));
  const readAs = async (role: string, client: string | null = null) => {
    const jar = await session.signInWithTotp(url, staffEmail(role));
    const log = vi.fn();
    return { read: await readNgen(session.sessionClient(url, jar), 30, client, log), log };
  };

  it("has the database's shape", () => {
    expectTypeOf<NgenAnswer>().toEqualTypeOf<NgenAnalytics>();
  });

  it.each(ROLE_ORDER)("%s: cost and names as the role table says", async (role) => {
    const matrix = readRoleMatrix();
    const { read } = await readAs(role);
    if (!mayAccess(matrix, role, "analytics", "r")) return expect(read).toBeNull();
    if (!read || read === "missing") throw new Error("no answer");
    expect(read.money).toBe(["superadmin", "finance"].includes(role));
    expect(JSON.stringify(read).includes("usd")).toBe(read.money);
    const named = JSON.stringify(read).includes(Object.values(NGEN_PEOPLE)[0]!);
    expect([read.names, named]).toEqual(Array(2).fill(mayAccess(matrix, role, "clients", "r")));
  });

  it("tells not there from failed, and refuses an amount that shouldn't have come", async () => {
    for (const [mode, answer] of [
      ["missing", "missing"],
      ["none", "missing"],
      ["down", null],
    ] as const) {
      await session.control(url, "ngen", { mode });
      expect((await readAs("ops")).read, mode).toBe(answer);
    }
    const leaky = {
      rpc: () => ({
        retry: () => ({
          abortSignal: async () => ({ data: { ...RAW, money: false }, error: null }),
        }),
      }),
    };
    const log = vi.fn();
    expect(await readNgen(leaky as never, 30, null, log)).toBeNull();
    expect(log).toHaveBeenCalledWith("error", "analytics_read_failed", {
      source: "ngen",
      reason: "shape",
    });
  });
});
