import { describe, expect, it } from "vitest";
import {
  daysToRead,
  leadsHref,
  NO_FILTERS,
  olderKey,
  parseLeadId,
  parseLeadsQuery,
  parseOlderId,
} from "./query";

const NONE = { ...NO_FILTERS, page: 1, problems: [] };
const ID = "00000000-0000-4000-8000-0000000a0001";

describe("the leads' address", () => {
  it("starts with no filter, and drops what isn't one", () => {
    expect(parseLeadsQuery({})).toEqual(NONE);
    expect(parseLeadsQuery({ type: "trade_in", status: ["new", "won"], page: "x" })).toEqual(NONE);
  });

  it("round-trips every filter, the page and the open lead", () => {
    const query = {
      brand: "fixture-brand",
      car: ID,
      type: "quote",
      status: "won",
      from: "2026-01-01",
      to: "2026-02-01",
    } as const;
    const params = Object.fromEntries(
      new URL(leadsHref(query, 3, ID), "http://localhost").searchParams,
    );
    expect(parseLeadsQuery(params)).toEqual({ ...query, page: 3, problems: [] });
    expect(parseLeadId(params)).toBe(ID);
    expect(leadsHref({})).toBe("/leads");
  });

  it("opens an older request by its number, never by anything as long as a phone's", () => {
    const { lead } = Object.fromEntries(
      new URL(leadsHref({}, 1, olderKey(12)), "http://localhost").searchParams,
    );
    expect([parseOlderId({ lead }), parseLeadId({ lead })]).toEqual([12, null]);
    for (const wrong of [
      "older-0",
      "older-",
      "older-1x",
      "older-201000000001",
      "12",
      ID,
      ["older-1"],
    ])
      expect(parseOlderId({ lead: wrong })).toBeNull();
  });

  it("still opens the two tabs' old addresses", () => {
    expect(parseLeadsQuery({ tab: "older", brand: "fixture-brand_1" })).toEqual({
      ...NONE,
      brand: "fixture-brand_1",
    });
    expect(parseLeadId({ tab: "inbox", lead: ID })).toBe(ID);
  });

  it.each([
    { from: "2026-01-01" },
    { to: "2026-01-01" },
    { from: "2026-01-02", to: "2026-01-01" },
    { from: "2026-02-30", to: "2026-03-01" },
    { from: "2025-01-01", to: "2026-02-05" },
    { from: ["2026-03-01", "x"], to: "2026-03-01" },
  ])("drops the dates %j and says so", (dates) => {
    expect(parseLeadsQuery(dates)).toEqual({ ...NONE, problems: ["dates"] });
  });

  it("refuses anything that could be a person's details", () => {
    for (const value of ["+999 100 200", "999100200300", "a@example.test", "A Person"]) {
      expect(parseLeadsQuery({ brand: value })).toEqual({ ...NONE, problems: ["brand"] });
      expect(parseLeadsQuery({ car: value })).toEqual({ ...NONE, problems: ["car"] });
    }
    for (const lead of ["1", "+999100200300", `${ID}x`, [ID], undefined])
      expect(parseLeadId({ lead })).toBeNull();
  });

  it("reads the days chosen, or the longest the database gives, up to today in Cairo", () => {
    const chosen = { ...NO_FILTERS, from: "2026-01-01", to: "2026-02-01" };
    expect(daysToRead(chosen, new Date())).toEqual({ from: "2026-01-01", to: "2026-02-01" });
    // 23:30 UTC on 9 December is already the 10th there.
    expect(daysToRead(NO_FILTERS, new Date("2026-12-09T23:30:00Z"))).toEqual({
      from: "2025-11-06",
      to: "2026-12-10",
    });
  });
});
