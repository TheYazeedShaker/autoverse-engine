import { describe, expect, it } from "vitest";
import type { CarDayRow } from "../../app/analytics/read";
import { shiftDay } from "../../app/analytics/query";
import { directoryOf, EVERYTHING, scopeOf, type CarSide } from "../cars/directory";
import { datesAt, marketLines, moversOf, topOf, visitsOf } from "./week";

const NOW = new Date("2026-12-30T09:00:00Z");
const DATES = datesAt(NOW);
const side = (id: string, brandKey: string, modelKey: string, markets: string[]): CarSide => ({
  id,
  brandKey,
  modelKey,
  markets,
  brandName: brandKey,
  modelName: modelKey.toUpperCase(),
  brand: { slug: "fxa", name: "Fixture A" },
});
const SIDES = [
  side("car-1", "fxa", "m1", ["QX"]),
  side("car-1", "fxa-qy", "m1", ["QY"]),
  side("car-2", "fxa", "m2", ["QX", "QY"]),
];
const row = (day: string, brand_id: string, model_id: string, used: number): CarDayRow => ({
  brand_id,
  model_id,
  day,
  opens: used * 2,
  sessions: used,
  seen: null,
  used,
});
/** The same number on each day of a window. */
const days = ([from]: readonly [string, string], brand: string, model: string, used: number) =>
  Array.from({ length: 7 }, (_, i) => row(shiftDay(from, i), brand, model, used));
const everywhere = scopeOf(SIDES, EVERYTHING);
const inQx = scopeOf(SIDES, { ...EVERYTHING, market: "QX" });
const directory = directoryOf(SIDES, true);

describe("the dates", () => {
  it("are 30 days with today, and two weeks of full days without it", () => {
    expect(DATES).toEqual({
      from: "2026-12-01",
      to: "2026-12-30",
      week: ["2026-12-23", "2026-12-29"],
      before: ["2026-12-16", "2026-12-22"],
    });
  });
  it("don't take the UTC day that is still running for a full one just after midnight in Cairo", () => {
    const night = datesAt(new Date("2026-12-29T22:30:00Z"));
    expect(night.to).toBe("2026-12-30");
    expect(night.week).toEqual(["2026-12-22", "2026-12-28"]);
  });
});

describe("the visits", () => {
  const rows = [
    row("2026-12-01", "fxa", "m1", 5),
    ...days(DATES.before, "fxa", "m1", 10),
    ...days(DATES.week, "fxa", "m1", 15),
    ...days(DATES.week, "fxa", "m2", 100),
    row("2026-12-30", "fxa", "m1", 900),
  ];
  it("leaves today out of the comparison and in the 30 days", () => {
    const v = visitsOf(rows, everywhere.has, DATES);
    expect([v.week, v.before, v.month]).toEqual([805, 70, 1780]);
    expect(v.change).toEqual({ kind: "up", percent: 1050 });
    expect(v.bars).toHaveLength(30);
    expect(v.bars.filter((b) => b.part === "week")).toHaveLength(7);
    expect(v.bars.at(-1)).toEqual({ day: "2026-12-30", used: 900, part: "today" });
    expect(v.bars[1]?.used).toBe(0);
  });
  it("with a market, has only what is surely from there", () => {
    expect(visitsOf(rows, inQx.has, DATES).week).toBe(105);
  });
  it("has no percentage while the week before isn't fully recorded, and no 0 before the first day", () => {
    const young = [row("2026-12-20", "fxa", "m1", 5), ...days(DATES.week, "fxa", "m1", 15)];
    const v = visitsOf(young, everywhere.has, DATES);
    expect(v.change).toEqual({ kind: "partial" });
    expect(v.bars[0]?.used).toBeNull();
    expect(moversOf(young, everywhere.has, directory, DATES)).toEqual([]);
  });
});

describe("the biggest changes", () => {
  const rows = [
    row("2026-12-01", "fxa", "m9", 1),
    // One car in two markets is one line.
    ...days(DATES.before, "fxa", "m1", 5),
    ...days(DATES.week, "fxa", "m1", 10),
    ...days(DATES.before, "fxa-qy", "m1", 5),
    ...days(DATES.week, "fxa-qy", "m1", 10),
    ...days(DATES.before, "fxa", "m2", 20),
    ...days(DATES.week, "fxa", "m2", 5),
    // 49 visits, from none: too few to say anything.
    ...days(DATES.week, "fxa", "small", 7),
    // 56 visits, from none.
    ...days(DATES.week, "fxa", "new", 8),
    ...days(DATES.before, "fxa", "same", 30),
    ...days(DATES.week, "fxa", "same", 30),
  ];
  it("needs 50 visits in one of the weeks, puts growth first and keeps the largest", () => {
    const movers = moversOf(rows, everywhere.has, directory, DATES);
    expect(movers.map((m) => [m.car, m.before, m.week])).toEqual([
      ["car-1", 70, 140],
      ["fxa/new", 0, 56],
      ["car-2", 140, 35],
    ]);
    expect(movers.map((m) => m.change)).toEqual([
      { kind: "up", percent: 100 },
      { kind: "new" },
      { kind: "down", percent: 75 },
    ]);
    expect(movers[0]?.keys).toHaveLength(2);
  });
  it("names the most used car of the week, one car for all its markets", () => {
    expect(topOf(rows, everywhere.has, directory, DATES)).toMatchObject({ car: "fxa/same" });
    expect(topOf([], everywhere.has, directory, DATES)).toBeNull();
  });
});

describe("by market", () => {
  const rows = [
    row("2026-12-10", "fxa", "m1", 10),
    row("2026-12-10", "fxa-qy", "m1", 20),
    row("2026-12-10", "fxa", "m2", 40),
    row("2026-12-10", "unknown", "x", 3),
  ];
  const lines = (market: string | null) =>
    marketLines(rows, SIDES, everywhere.marketsOf, market).map((l) => [l.key, l.visits]);
  it("gives what two markets share a line of its own, and loses no visit", () => {
    expect(lines(null)).toEqual([
      ["QX QY", 40],
      ["QY", 20],
      ["QX", 10],
      ["", 3],
    ]);
  });
  it("with one chosen, has its own line and the shared one", () => {
    expect(lines("QX")).toEqual([
      ["QX QY", 40],
      ["QX", 10],
    ]);
  });
});
