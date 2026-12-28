import { describe, expect, it } from "vitest";
import {
  hasNextPage,
  OLDER_MAX_OFFSET,
  OLDER_PAGE_SIZE,
  olderHref,
  parseOlderQuery,
} from "./older-query";

/** 23:30 UTC on 9 December is already 10 December in the database's time zone (UTC+2). */
const NOW = new Date("2026-12-09T23:30:00Z");
const LAST_90 = { from: "2026-09-12", to: "2026-12-10" };

describe("the older leads' filters", () => {
  it("start at the last 90 local days, every brand, the newest page", () => {
    expect(parseOlderQuery({}, NOW)).toEqual({ ...LAST_90, brand: null, page: 1, problems: [] });
  });

  it("take real dates up to 400 days apart, both ends counted", () => {
    const at400 = { from: "2025-11-06", to: "2026-12-10" };
    expect(parseOlderQuery(at400, NOW)).toMatchObject({ ...at400, problems: [] });
    expect(parseOlderQuery({ ...at400, from: "2025-11-05" }, NOW)).toMatchObject({
      ...LAST_90,
      problems: ["dates", "range"],
    });
  });

  it.each([
    [{ from: "2026-12-10", to: "2026-12-01" }, ["dates", "range"]],
    [{ from: "2026-02-30", to: "2026-03-01" }, ["dates"]],
    [{ from: "yesterday", to: "2026-03-01" }, ["dates"]],
    [{ from: "2026-03-01" }, ["dates"]],
    [{ from: "1999-12-31", to: "2000-01-02" }, ["dates"]],
    [{ from: ["2026-03-01", "x"], to: "2026-03-01" }, ["dates"]],
  ])("fall back for %j and say so", (params, problems) => {
    expect(parseOlderQuery(params, NOW)).toMatchObject({ ...LAST_90, problems });
  });

  it("take a brand ID, and refuse anything that could be a person's details", () => {
    expect(parseOlderQuery({ brand: " fixture-brand_1 " }, NOW).brand).toBe("fixture-brand_1");
    for (const brand of [
      "+999 100 200",
      "999100200300",
      "a@example.test",
      "A Person",
      "a".repeat(65),
    ])
      expect(parseOlderQuery({ brand }, NOW)).toMatchObject({ brand: null, problems: ["brand"] });
  });

  it("keep the page inside what the database will read", () => {
    expect(parseOlderQuery({ page: "3" }, NOW).page).toBe(3);
    for (const page of ["0", "-1", "x", "1e3", "99999"])
      expect(parseOlderQuery({ page }, NOW).page).toBe(1);
    const last = parseOlderQuery({ page: "9999" }, NOW).page;
    expect((last - 1) * OLDER_PAGE_SIZE).toBe(OLDER_MAX_OFFSET);
    expect(hasNextPage(last, 1_000_000)).toBe(false);
    expect(hasNextPage(1, OLDER_PAGE_SIZE)).toBe(false);
    expect(hasNextPage(1, OLDER_PAGE_SIZE + 1)).toBe(true);
  });

  it("round-trip through the address", () => {
    const query = { from: "2026-01-01", to: "2026-02-01", brand: "fixture-brand" };
    const url = new URL(olderHref(query, 2), "http://localhost");
    expect(url.searchParams.get("tab")).toBe("older");
    expect(parseOlderQuery(Object.fromEntries(url.searchParams), NOW)).toEqual({
      ...query,
      page: 2,
      problems: [],
    });
  });
});
