// The Overview's figures (A6): the sums, what each role gets, and that a missing figure is never 0.
// The reads run with the real Supabase client against the contract fake (e2e/fake-stack), whose area
// answers come from A2's own role x area table.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FIXTURE_LEAD_NAME, ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import type { StaffMember } from "../auth/decide";
import type { CarSide } from "../cars/directory";
import { duration, overviewCards } from "./cards";
import { averageUsed, dateIn, readOverview, sumVisits } from "./figures";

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

async function read(
  role: string,
  now?: Date,
  chosen?: { market: string | null; sides: readonly CarSide[] },
) {
  const email = staffEmail(role);
  const jar = await session.signInWithTotp(url, email, COOKIE);
  const { id } = session.account(email);
  const staff = { userId: id, role, name: "Fixture" } as StaffMember;
  const log = vi.fn();
  const before = stack.state.log.length;
  const figures = await readOverview(
    session.sessionClient(url, jar, COOKIE),
    staff,
    log,
    now,
    chosen,
  );
  const calls = stack.state.log.slice(before).map((r) => r.path.replace("/rest/v1/rpc/", ""));
  return { figures, cards: overviewCards(figures), log, calls };
}

describe("dates", () => {
  it("is the calendar day in the zone, across midnight, a month's end and summer time", () => {
    const late = new Date("2026-01-31T22:30:00Z");
    expect(dateIn("UTC", late)).toBe("2026-01-31");
    expect(dateIn("Africa/Cairo", late)).toBe("2026-02-01");
    expect(dateIn("Africa/Cairo", late, -7)).toBe("2026-01-25");
    expect(dateIn("Africa/Cairo", new Date("2026-07-01T21:30:00Z"))).toBe("2026-07-02");
  });
});

describe("the sums", () => {
  const row = {
    brand_id: "a",
    model_id: "x",
    opens: 10,
    sessions: 10,
    used: 0,
    seen: null,
    avg_seconds: null,
    devices: {},
  };

  it("has no figures, not zeros, without rows", () => {
    expect(sumVisits([])).toBeNull();
    expect(averageUsed([])).toBeNull();
  });

  it("keeps what wasn't recorded apart from 0", () => {
    expect(sumVisits([row])).toMatchObject({
      seen: null,
      averageSeconds: null,
      phoneShare: null,
      used: 0,
    });
    expect(sumVisits([{ ...row, seen: 0 }, row])?.seen).toBe(0);
  });

  it("weights the time by visits and leaves untimed ones out", () => {
    const rows = [
      { ...row, sessions: 30, avg_seconds: 100 },
      { ...row, sessions: 10, avg_seconds: 20 },
      { ...row, sessions: 500 },
    ];
    expect(sumVisits(rows)?.averageSeconds).toBe(80);
  });

  it("averages over the days that have figures, not over brands", () => {
    expect(
      averageUsed([
        { brand_id: "a", day: "2026-01-01", used: 10 },
        { brand_id: "b", day: "2026-01-01", used: 20 },
        { brand_id: "a", day: "2026-01-02", used: 30 },
      ]),
    ).toBe(30);
  });

  it("writes a duration in minutes and seconds", () => {
    expect([0, 42.4, 60, 222].map(duration)).toEqual(["0s", "42s", "1m 0s", "3m 42s"]);
  });
});

describe("the cards", () => {
  it("are the design's four, with Nmesis's figures, for a role that reads both areas", async () => {
    const { cards } = await read("ops");
    expect(cards.map((c) => [c.label, c.value, c.meta])).toEqual([
      ["Used today", "300", "2 models · 7-day average 280"],
      ["Leads today", "12", "7-day average 9"],
      ["Opened today", "1,234", "2 brands · 650 seen"],
      ["Sessions today", "900", "avg 2m 55s · 56% on phones"],
    ]);
  });

  it.each(ROLE_ORDER)(
    "give %s only what the role table allows, and ask for nothing else",
    async (role) => {
      const { figures, cards, calls } = await read(role);
      const analytics = mayAccess(matrix, role, "analytics", "r");
      const leads = mayAccess(matrix, role, "leads", "r");
      expect(figures.visits.state).toBe(analytics ? "ok" : "hidden");
      expect(figures.leads.state).toBe(leads ? "ok" : "hidden");
      expect(cards.map((c) => c.key)).toEqual([
        ...(analytics ? ["used"] : []),
        ...(leads ? ["leads"] : []),
        ...(analytics ? ["opened", "sessions"] : []),
      ]);
      expect(calls.some((c) => c.startsWith("admin_analytics_"))).toBe(analytics);
      expect(calls.includes("admin_legacy_leads")).toBe(leads);
    },
  );

  it("carry no lead's name and no amount of money", async () => {
    const { figures, log } = await read("superadmin");
    const all = JSON.stringify([figures, log.mock.calls]);
    expect(all).not.toContain(FIXTURE_LEAD_NAME);
    expect(all).not.toMatch(/amount|cost|price|revenue|usd|aed/i);
  });

  it("say there are no figures yet when today has no rollup, and 0 for no leads", async () => {
    await session.control(url, "overview", { figures: "empty" });
    const { cards } = await read("ops");
    expect(cards.map((c) => [c.value, c.meta])).toEqual([
      ["—", "No figures yet today"],
      ["0", "7-day average 0"],
      ["—", "No figures yet today"],
      ["—", "No figures yet today"],
    ]);
  });

  it("say they couldn't be loaded when the reads fail, and log a reason without the message", async () => {
    await session.control(url, "overview", { figures: "down" });
    const { cards, log } = await read("ops");
    expect(cards.map((c) => [c.value, c.failed])).toEqual(Array(4).fill(["—", true]));
    expect(log).toHaveBeenCalledWith("error", "overview_read_failed", {
      source: "period_totals",
      reason: "XX000",
    });
  });
});

describe("one market", () => {
  const side = (brandKey: string, modelKey: string, market: string | null): CarSide => ({
    id: `${brandKey} ${modelKey}`,
    brandKey,
    modelKey,
    market,
    brandName: brandKey,
    modelName: modelKey,
    brand: null,
  });
  const sides = [
    side("fixture-one", "m1", "QX"),
    side("fixture-one", "m2", "QX"),
    side("fixture-two", "m3", "QY"),
  ];
  const values = async (market: string, all: CarSide[] = sides) =>
    (await read("ops", undefined, { market, sides: all })).cards.map((c) => [c.value, c.meta]);

  it("follows it on every card, and the two markets add up to all of them", async () => {
    expect(await values("QX")).toEqual([
      ["300", "2 models · 7-day average 210"],
      ["9", "7-day average 7"],
      ["1,100", "1 brand · 650 seen"],
      ["800", "avg 2m 55s · 63% on phones"],
    ]);
    expect(await values("QY")).toEqual([
      ["0", "0 models · 7-day average 70"],
      ["3", "7-day average 2"],
      ["134", "1 brand"],
      ["100", "0% on phones"],
    ]);
  });

  it("is 0, not missing, in a market where nobody came", async () => {
    expect((await values("QZ")).map(([value]) => value)).toEqual(["0", "0", "0", "0"]);
  });

  it("says beside what is only counted by brand that it can't be split", async () => {
    const mixed = [...sides, side("fixture-one", "m9", "QY")];
    expect(await values("QX", mixed)).toEqual([
      ["300", "2 models · no average for one market"],
      ["—", "Counted by brand, so they can't be split by market"],
      ["1,100", "1 brand · 650 seen"],
      ["800", "avg 2m 55s · 63% on phones"],
    ]);
  });
});
