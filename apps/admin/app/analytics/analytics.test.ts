// The Analytics page's sums, periods and words (A19b), and its reads with the real Supabase client
// against the contract fake. The sums follow the current admin's; the PR's table says which is which.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { historyStart } from "../../e2e/fake-stack/analytics.mjs";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import type { StaffMember } from "../../lib/auth/decide";
import { linePath, niceTop } from "./lines";
import {
  changeOf,
  daysOf,
  deviceShares,
  groups,
  heatStep,
  hourGrid,
  ranked,
  rate,
  speedPoints,
  testDrivesOf,
  totalsOf,
  type TotalsRow,
} from "./figures";
import { analyticsHref, parseAnalyticsQuery, shiftDay } from "./query";
import {
  readCarDays,
  readCarNames,
  readHours,
  readLeadCounts,
  readTraffic,
  readUptime,
  readVisits,
} from "./read";
import { changeWords, cityName, duration, nameOf, namesOf, percent, speedWords } from "./words";

const NOW = new Date("2026-12-29T10:00:00Z");
const row = (more: Partial<TotalsRow> = {}): TotalsRow => ({
  brand_id: "a",
  model_id: "x",
  opens: 100,
  sessions: 80,
  seen: 50,
  used: 10,
  avg_seconds: 30,
  used_avg_seconds: 60,
  used_timed_sessions: 10,
  devices: {},
  countries: {},
  cities: {},
  ...more,
});

describe("the period", () => {
  const of = (params: Record<string, string>, now = NOW) => {
    const q = parseAnalyticsQuery(params, now);
    return [q.key, q.from, q.to, q.days, q.previousFrom, q.previousTo];
  };

  it("is the design's thirty days, or one of the current admin's, with the same length before it", () => {
    expect(of({})).toEqual(["30d", "2026-11-30", "2026-12-29", 30, "2026-10-31", "2026-11-29"]);
    expect(of({ period: "today" }).slice(1, 4)).toEqual(["2026-12-29", "2026-12-29", 1]);
    expect(of({ period: "7d" }).slice(1)).toEqual([
      "2026-12-23",
      "2026-12-29",
      7,
      "2026-12-16",
      "2026-12-22",
    ]);
    expect(of({ period: "month" }).slice(1, 3)).toEqual(["2026-12-01", "2026-12-29"]);
    expect(of({ period: "lastmonth" }).slice(1, 3)).toEqual(["2026-11-01", "2026-11-30"]);
  });

  it("takes today from Cairo's calendar", () => {
    expect(of({ period: "today" }, new Date("2026-12-31T22:30:00Z"))[1]).toBe("2027-01-01");
  });

  it("takes two dates, up to 400 days, and says when it can't", () => {
    expect(of({ from: "2026-12-01", to: "2026-12-10" })[0]).toBe("custom");
    const problems = (params: Record<string, string>) => parseAnalyticsQuery(params, NOW).problems;
    expect(problems({ from: "2026-02-30", to: "2026-03-01" })).toEqual(["dates"]);
    expect(problems({ from: "2026-12-01" })).toEqual(["dates"]);
    expect(problems({ from: "2026-12-10", to: "2026-12-01" })).toEqual(["range"]);
    expect(problems({ from: "2025-11-25", to: "2026-12-29" })).toEqual([]);
    expect(problems({ from: "2025-11-24", to: "2026-12-29" })).toEqual(["range"]);
    expect(problems({ brand: "a' or 1=1" })).toEqual(["brand"]);
  });

  it("takes a brand or a car, as the Catalogue writes them, and a car says its own brand", () => {
    const of = (params: Record<string, string>) => {
      const { brand, car, problems } = parseAnalyticsQuery(params, NOW);
      return [brand, car, problems];
    };
    const id = "ca400000-0000-4000-8000-000000000001";
    expect(of({ car: id, brand: "fxa" })).toEqual([null, id, []]);
    expect(of({ car: "fxa/alpha-01" })).toEqual([null, "fxa/alpha-01", []]);
    expect(of({ car: "fxa" })).toEqual([null, null, ["car"]]);
    expect(of({ car: "fxa/a' or 1=1" })).toEqual([null, null, ["car"]]);
    expect(analyticsHref(parseAnalyticsQuery({ car: id }, NOW), { car: id }, "visits")).toBe(
      `/analytics?period=30d&car=${id}&tab=visits`,
    );
  });

  it("goes in the address with the brand", () => {
    const custom = parseAnalyticsQuery({ from: "2026-12-01", to: "2026-12-10" }, NOW);
    expect(analyticsHref(custom, { brand: "fxa" })).toBe(
      "/analytics?from=2026-12-01&to=2026-12-10&brand=fxa",
    );
    expect(analyticsHref({ ...custom, key: "7d" }, {})).toBe("/analytics?period=7d");
  });
});

describe("the sums", () => {
  it("weight each time by its own visits, and keep not recorded apart from 0", () => {
    const rows = [
      row(),
      row({ sessions: 20, avg_seconds: 80, used_avg_seconds: null, seen: null }),
      row({ sessions: 900, avg_seconds: null, used_timed_sessions: 0, seen: 0 }),
    ];
    expect(totalsOf(rows)).toMatchObject({ visitSeconds: 40, usedSeconds: 60, seen: 50 });
    expect(
      totalsOf([row({ seen: null, avg_seconds: null, used_avg_seconds: null })]),
    ).toMatchObject({ seen: null, visitSeconds: null, usedSeconds: null });
    expect(totalsOf([row({ seen: 0 })]).seen).toBe(0);
  });

  it("give no rate of nothing", () => {
    expect([rate(13, 1000), rate(0, 10), rate(0, 0), rate(null, 10)]).toEqual([1.3, 0, null, null]);
  });

  it("compare only with a period that was fully recorded", () => {
    expect(changeOf(112, 100, true)).toEqual({ kind: "up", percent: 12 });
    expect(changeOf(1184, 100, false)).toEqual({ kind: "partial" });
    expect(changeOf(1000, 999, true)).toEqual({ kind: "same" });
    expect(changeOf(5, 0, true)).toEqual({ kind: "new" });
    expect([changeOf(0, 0, true), changeOf(null, 5, true)]).toEqual([null, null]);
    expect(changeWords({ kind: "down", percent: 4 }, 1)).toBe("Down 4% vs the day before");
  });

  it("rank places with everywhere else last, and devices by visit", () => {
    const rows: Record<string, number>[] = [
      { other: 900, "Cairo, EG": 60 },
      { "Giza, EG": 40, "Cairo, EG": 0 },
    ];
    expect(ranked(rows).map((r) => [r.name, r.share])).toEqual([
      ["Cairo, EG", 6],
      ["Giza, EG", 4],
      ["other", 90],
    ]);
    expect(deviceShares([row({ devices: { phone: 78, desktop: 19, tablet: 3, tv: 50 } })])).toEqual(
      [
        { name: "phone", count: 78, share: 78 },
        { name: "desktop", count: 19, share: 19 },
        { name: "tablet", count: 3, share: 3 },
      ],
    );
    expect(deviceShares([row()])).toEqual([]);
  });

  it("group by brand and by model, most opened first, without the ones nobody opened", () => {
    const rows = [
      row(),
      row({ model_id: "y", opens: 300 }),
      row({ brand_id: "b", opens: 350 }),
      row({ brand_id: "c", opens: 0, sessions: 0 }),
    ];
    expect(groups("brand", rows, [row({ opens: 200 })], true)).toMatchObject([
      { brandId: "a", modelId: null, opens: 400, change: { kind: "up", percent: 100 } },
      { brandId: "b", opens: 350, change: { kind: "new" } },
    ]);
    expect(groups("model", rows, [], true).map((g) => g.modelId)).toEqual(["x", "y", "x"]);
  });

  it("fill a quiet day with 0, and leave a day nobody recorded empty", () => {
    const day = (d: string, seen: number | null) => ({
      brand_id: "a",
      day: d,
      opens: 5,
      sessions: 4,
      seen,
      used: 1,
    });
    const days = daysOf(
      [day("2026-11-16", null), day("2026-11-19", 3)],
      "2026-11-15",
      "2026-11-21",
      "2026-11-16",
      "2026-11-21",
    );
    expect(days.map((d) => [d.opens, d.seen])).toEqual([
      [null, null], // before the history
      [5, null], // before `seen` was recorded
      [0, null],
      [0, 0],
      [5, 3],
      [0, 0],
      [null, null], // today, not rolled up yet
    ]);
  });

  it("put the hours on a Sunday-first week and shade them by the square root", () => {
    const grid = hourGrid([
      { dow: 0, hour: 9, opens: 4 },
      { dow: 4, hour: 21, opens: 100 },
      { dow: 9, hour: 1, opens: 7 },
    ]);
    expect(grid).toMatchObject({ most: 100, total: 104, busiest: { dow: 4, hour: 21 } });
    expect([0, 1, 4, 5, 100].map((n) => heatStep(n, 100))).toEqual([0, 1, 1, 2, 5]);
    expect(hourGrid([]).busiest).toBeNull();
  });
});

describe("the chart's line", () => {
  it("breaks at a gap, and draws a lone day as a dot", () => {
    expect(linePath([0, 10, null, 5], 10)).toBe("M0.0 180.0L200.0 0.0M600.0 90.0h0");
    expect(linePath([5], 10)).toBe("M300.0 90.0h0");
    expect(linePath([null, null], 10)).toBe("");
    expect([0, 7, 1234, 5000].map(niceTop)).toEqual([4, 10, 2000, 5000]);
  });
});

describe("the words", () => {
  it("write figures as the current admin does, and names from ids", () => {
    expect([0.04, 0.4, 9.96, 63.2, null].map(percent)).toEqual([
      "under 0.1%",
      "0.4%",
      "10.0%",
      "63%",
      "—",
    ]);
    expect([null, 48, 84].map(duration)).toEqual(["—", "48s", "1m 24s"]);
    expect([nameOf("fxa", "brand"), nameOf("fixture-two", "brand")]).toEqual([
      "FXA",
      "Fixture Two",
    ]);
    expect([nameOf("alpha-01", "model"), nameOf("s05-pro", "model")]).toEqual([
      "Alpha 01",
      "S05 Pro",
    ]);
    expect(["Cairo, EG", "other", "Somewhere"].map(cityName)).toEqual([
      "Cairo, Egypt",
      "Everywhere else",
      "Somewhere",
    ]);
  });
});

describe("names, test drives and speed", () => {
  it("prefer the official name, and write the id for a car without one", () => {
    const car = { brand_id: "fxa", model_id: "alpha-01" };
    const names = namesOf([
      { ...car, brand_name: null, model_name: "Alpha One" },
      { ...car, model_id: "alpha-02", brand_name: "Fixture A", model_name: null },
    ]);
    expect([names.brand("fxa"), names.brand("fixture-two")]).toEqual(["Fixture A", "Fixture Two"]);
    expect([names.model("fxa", "alpha-01"), names.model("fxa", "alpha-02")]).toEqual([
      "Alpha One",
      "Alpha 02",
    ]);
    // Another brand's model with the same id keeps its own.
    expect(names.model("fixture-two", "alpha-01")).toBe("Alpha 01");
    expect(namesOf(null).brand("fxa")).toBe("FXA");
  });

  it("count test drives, not price requests", () => {
    const of = (kind: string, requests: number) => ({
      brand_id: "a",
      model_id: "x",
      kind,
      requests,
    });
    expect(testDrivesOf([of("test_drive", 3), of("build_price", 9), of("test_drive", 2)])).toBe(5);
    expect(testDrivesOf([])).toBe(0);
  });

  it("put the speed on every hour of one or two days, and every day of more, with gaps", () => {
    const at = (time: string) => ({
      at: time,
      requests: 10,
      problems: 0,
      median_ms: 100,
      slow_ms: null,
    });
    const hours = speedPoints([at("2026-12-02T01:00:00+00:00")], { from: "2026-12-01", days: 2 });
    expect(hours).toHaveLength(48);
    expect(hours.flatMap((p, i) => (p.middle === null ? [] : [i]))).toEqual([25]);
    const days = speedPoints([at("2026-12-03T00:00:00+00:00")], { from: "2026-12-01", days: 3 });
    expect(days.map((p) => p.middle)).toEqual([null, null, 100]);
    expect(days[2]).toMatchObject({ requests: 10, problems: 0, slow: null });
  });

  it("write seconds as the current admin does", () => {
    expect([200, 1234, 80, 4, null].map(speedWords)).toEqual([
      "0.2 s",
      "1.2 s",
      "0.08 s",
      "0.004 s",
      "—",
    ]);
  });
});

describe("the reads", () => {
  const COOKIE = "sb-fixture-auth-token";
  const matrix = readRoleMatrix();
  let stack: FakeStack;
  let url: string;
  beforeAll(async () => {
    stack = createFakeStack();
    url = await stack.listen(0);
  });
  afterAll(() => stack.close());
  beforeEach(() => session.control(url, "reset"));

  const today = () => new Date().toISOString().slice(0, 10);
  async function as(role: string) {
    const email = staffEmail(role);
    const jar = await session.signInWithTotp(url, email, COOKIE);
    return {
      supabase: session.sessionClient(url, jar, COOKIE),
      staff: { userId: session.account(email).id, role, name: "Fixture" } as StaffMember,
      log: vi.fn(),
    };
  }
  const custom = (from: string, to: string) => parseAnalyticsQuery({ from, to }, new Date());

  it("get days that add up to the period", async () => {
    const { supabase, log } = await as("read_only");
    const query = custom(shiftDay(today(), -40), shiftDay(today(), -1));
    const data = await readVisits(supabase, query, log);
    expect(data?.comparable).toBe(true);
    const inPeriod = data?.days?.filter((d) => d.day >= query.from) ?? [];
    expect(inPeriod.reduce((n, d) => n + d.opens, 0)).toBe(totalsOf(data?.now ?? []).opens);
    expect(log).not.toHaveBeenCalled();
  });

  it("ask for the days page by page, past PostgREST's row cap", async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({
      brand_id: `b${i}`,
      day: "2026-12-01",
      opens: 1,
      sessions: 1,
      seen: null,
      used: 0,
    }));
    const rpc = (name: string) => {
      let data: unknown[] = name.endsWith("brand_daily") ? all : [];
      const chain = {
        range: (from: number, to: number) => ((data = all.slice(from, to + 1)), chain),
        limit: () => chain,
        retry: () => chain,
        abortSignal: async () => ({ data, error: null }),
      };
      return chain;
    };
    const client = { rpc } as unknown as Parameters<typeof readVisits>[0];
    const data = await readVisits(client, custom("2026-12-01", "2026-12-01"), vi.fn());
    expect(data?.days).toHaveLength(2 * 2300); // the period, and the one before it
  });

  it("don't compare with a period that begins before the history", async () => {
    const { supabase, log } = await as("read_only");
    const data = await readVisits(supabase, custom(shiftDay(today(), -59), today()), log);
    expect(data).toMatchObject({ comparable: false, historyStart: historyStart() });
  });

  it("say they failed, with a reason, and never a half figure", async () => {
    await session.control(url, "analytics", { mode: "down" });
    const { supabase, staff, log } = await as("ops");
    expect(await readVisits(supabase, custom("2026-12-01", "2026-12-02"), log)).toBeNull();
    expect(await readHours(supabase, custom("2026-12-01", "2026-12-02"), [{}], log)).toBeNull();
    expect(await readUptime(supabase, staff, () => true, new Date(), log)).toEqual({
      state: "failed",
    });
    expect(log).toHaveBeenCalledWith("error", "analytics_read_failed", {
      source: "period_totals",
      reason: "XX000",
    });
  });

  const late = async (role: string) => {
    const { supabase, staff, log } = await as(role);
    const query = custom(shiftDay(today(), -7), shiftDay(today(), -1));
    return {
      names: await readCarNames(supabase, log),
      leads: await readLeadCounts(supabase, query, log),
      traffic: await readTraffic(supabase, staff, query, log),
      log,
    };
  };

  it("without the three late functions, give nothing and report no failure", async () => {
    const { log, ...rest } = await late("ops");
    expect(rest).toEqual({ names: null, leads: "missing", traffic: { state: "hidden" } });
    expect(log.mock.calls.every(([level]) => level === "warn")).toBe(true);
  });

  it("with them, give names, both periods' requests, and the speed to operations only", async () => {
    await session.control(url, "analytics", { late: "normal" });
    const ops = await late("ops");
    expect(ops.names).toHaveLength(3);
    expect(ops.leads).not.toBe("missing");
    const { now, before } = ops.leads as Exclude<typeof ops.leads, "missing" | null>;
    expect([testDrivesOf(now), testDrivesOf(before)]).toEqual([63, 35]);
    expect(ops.traffic).toMatchObject({ state: "ok", data: { length: 6 } });
    expect(ops.log).not.toHaveBeenCalled();
    const viewer = await late("read_only");
    expect(viewer.traffic).toEqual({ state: "hidden" });
    expect(viewer.names).toHaveLength(3);
  });

  it("give one car's days, both periods, that add up to its own figures", async () => {
    const { supabase, log } = await as("finance");
    const query = custom(shiftDay(today(), -7), shiftDay(today(), -1));
    const one = [{ brand: "fxa", model: "alpha-01" }];
    expect(await readCarDays(supabase, query, one, log)).toBe("missing");
    expect(await readCarDays(supabase, query, [], log)).toEqual([]);
    await session.control(url, "analytics", { cars: "normal" });
    const days = await readCarDays(supabase, query, one, log);
    if (!days || days === "missing") throw new Error("no days");
    expect(new Set(days.map((d) => d.model_id))).toEqual(new Set(["alpha-01"]));
    expect(days).toHaveLength(14);
    const visits = await readVisits(supabase, query, log);
    const mine = (visits?.now ?? []).filter((r) => r.model_id === "alpha-01");
    const used = days.filter((d) => d.day >= query.from).reduce((n, d) => n + d.used, 0);
    expect(used).toBe(totalsOf(mine).used);
    await session.control(url, "analytics", { cars: "down" });
    expect(await readCarDays(supabase, query, one, log)).toBeNull();
  });

  it("say which of the three failed", async () => {
    await session.control(url, "analytics", { late: "down" });
    const { log, ...rest } = await late("ops");
    expect(rest).toEqual({ names: null, leads: null, traffic: { state: "failed" } });
    expect(log.mock.calls.map(([, , more]) => (more as { source: string }).source).sort()).toEqual([
      "car_names",
      "lead_counts",
      "lead_counts_before",
      "traffic",
    ]);
  });

  it.each(ROLE_ORDER)("give %s the picture checks only with the system area", async (role) => {
    const { supabase, staff, log } = await as(role);
    const before = stack.state.log.length;
    const uptime = await readUptime(supabase, staff, () => true, new Date(), log);
    const asked = stack.state.log.slice(before).some((r) => r.path.endsWith("admin_ops_uptime"));
    const may = mayAccess(matrix, role, "system", "r");
    expect(asked).toBe(may);
    expect(uptime).toEqual(
      may ? { state: "ok", data: { checks: 10000, ok: 9990, percent: 99.9 } } : { state: "hidden" },
    );
  });
});
