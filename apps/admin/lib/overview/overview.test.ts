// The Overview's figures (A6): the sums, what each role gets, and that a missing figure is never 0.
// The reads run with the real Supabase client against the contract fake (e2e/fake-stack), whose area
// answers come from A2's own role x area table.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FIXTURE_LEAD_NAME, ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import type { StaffMember } from "../auth/decide";
import { duration, overviewCards } from "./cards";
import { averageOpens, dateIn, readOverview, sumVisits } from "./figures";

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

async function read(role: string, now?: Date) {
  const email = staffEmail(role);
  const jar = await session.signInWithTotp(url, email, COOKIE);
  const { id } = session.account(email);
  const staff = { userId: id, role, name: "Fixture" } as StaffMember;
  const log = vi.fn();
  const before = stack.state.log.length;
  const figures = await readOverview(session.sessionClient(url, jar, COOKIE), staff, log, now);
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
    opens: 10,
    sessions: 10,
    used: 0,
    seen: null,
    avg_seconds: null,
    devices: {},
  };

  it("has no figures, not zeros, without rows", () => {
    expect(sumVisits([])).toBeNull();
    expect(averageOpens([])).toBeNull();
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
      averageOpens([
        { day: "2026-01-01", opens: 10 },
        { day: "2026-01-01", opens: 20 },
        { day: "2026-01-02", opens: 30 },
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
      ["Opened today", "1,234", "2 brands · 7-day average 1,000"],
      ["Used today", "300", "2 models · 650 seen"],
      ["Leads today", "12", "7-day average 9"],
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
        ...(analytics ? ["opened", "used"] : []),
        ...(leads ? ["leads"] : []),
        ...(analytics ? ["sessions"] : []),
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
      ["—", "No figures yet today"],
      ["0", "7-day average 0"],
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
