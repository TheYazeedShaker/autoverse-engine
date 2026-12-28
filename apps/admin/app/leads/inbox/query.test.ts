import { describe, expect, it } from "vitest";
import { hasNextInboxPage, inboxHref, parseInboxQuery, parseLeadId } from "./query";

const NONE = { type: null, status: null, from: null, to: null, page: 1, badDates: false };
const ID = "00000000-0000-4000-8000-0000000a0001";

describe("the inbox's address", () => {
  it("starts with no filter, and drops what isn't one", () => {
    expect(parseInboxQuery({})).toEqual(NONE);
    expect(parseInboxQuery({ type: "trade_in", status: ["new", "won"], page: "x" })).toEqual(NONE);
  });

  it("takes closed-list values, both dates and a page, and round-trips", () => {
    const query = { type: "quote", status: "won", from: "2026-01-01", to: "2026-02-01" } as const;
    const url = new URL(inboxHref(query, 3, ID), "http://localhost");
    const params = Object.fromEntries(url.searchParams);
    expect(parseInboxQuery(params)).toEqual({ ...query, page: 3, badDates: false });
    expect(parseLeadId(params)).toBe(ID);
  });

  it.each([
    { from: "2026-01-01" },
    { to: "2026-01-01" },
    { from: "2026-01-02", to: "2026-01-01" },
    { from: "2026-02-30", to: "2026-03-01" },
    { from: "2025-01-01", to: "2026-02-05" },
  ])("drops the dates %j and says so", (dates) => {
    expect(parseInboxQuery(dates)).toEqual({ ...NONE, badDates: true });
  });

  it("opens the list for anything that isn't a lead's id", () => {
    for (const lead of ["1", "+999100200300", `${ID}x`, [ID], undefined])
      expect(parseLeadId({ lead })).toBeNull();
  });

  it("stays inside what the database reads", () => {
    const last = parseInboxQuery({ page: "9999" }).page;
    expect((last - 1) * 50).toBe(10_000);
    expect(hasNextInboxPage(last, 1_000_000)).toBe(false);
    expect(hasNextInboxPage(1, 51)).toBe(true);
    expect(hasNextInboxPage(1, 50)).toBe(false);
  });
});
