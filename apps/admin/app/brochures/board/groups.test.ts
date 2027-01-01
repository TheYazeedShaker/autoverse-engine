import { describe, expect, it } from "vitest";
import type { Line } from "../line";
import { boardHref, parseBrochuresQuery } from "../query";
import { byBrand, leftWords, linesIn, NEXT, startNext, toFinish } from "./groups";

const line = (name: string, more: Partial<Line> = {}): Line => ({
  key: `${name} ${more.market ?? "QX"}`,
  name,
  carHref: `/catalogue?car=${name}`,
  brand: "fxa",
  brandName: "FXA",
  brandHref: null,
  market: "QX",
  marketName: "QX",
  state: "none",
  earlier: false,
  work: false,
  changed: false,
  missing: "",
  lacks: [],
  detail: "",
  visits: null,
  visitsHref: null,
  openHref: null,
  pageHref: null,
  edit: null,
  used: null,
  picture: null,
  cars: [],
  ...more,
});
const names = (lines: readonly Line[]) => lines.map((l) => l.name);

describe("the groups", () => {
  it("finish first what misses least, a new version of a live one included, in the lines' order", () => {
    const lines = [
      line("Far", { state: "work", work: true, lacks: ["text", "photos", "figures"] }),
      line("Near", { state: "published", work: true, lacks: ["design"] }),
      line("Ready", { state: "work", work: true }),
      line("Also near", { state: "work", work: true, lacks: ["text"] }),
      line("Live", { state: "published" }),
    ];
    expect(names(toFinish(lines))).toEqual(["Ready", "Near", "Also near", "Far"]);
  });

  it("start next with a few cars nobody started, each car once", () => {
    const lines = [
      line("Taken", { state: "down" }),
      line("One"),
      line("One", { market: "QY" }),
      ...["Two", "Three", "Four", "Five"].map((n) => line(n)),
    ];
    expect(names(startNext(lines))).toEqual(["One", "Two", "Three", "Four"]);
    expect(startNext(lines)).toHaveLength(NEXT);
  });

  it("have every line by brand, each counted once, the most done first, then the most used", () => {
    const of = (brand: string, more: Partial<Line>) =>
      line(`${brand} car`, { brand, brandName: brand, ...more });
    const lines = [
      of("quiet", { used: 2 }),
      of("busy", { used: 900 }),
      of("done", { state: "published", work: true }),
      of("done", { state: "down" }),
    ];
    const groups = byBrand(lines);
    expect(groups.map((g) => g.slug)).toEqual(["done", "busy", "quiet"]);
    expect(groups[0]).toMatchObject({ published: 1, work: 0, down: 1, none: 0 });
    expect(groups.flatMap((g) => g.lines)).toHaveLength(lines.length);
  });

  it("follow the brand and every word of the search", () => {
    const lines = [line("Alpha 05"), line("Alpha 06", { brand: "fxb", brandName: "FXB" })];
    expect(names(linesIn(lines, { brand: "", search: "06 fxb" }))).toEqual(["Alpha 06"]);
    expect(names(linesIn(lines, { brand: "fxa", search: "" }))).toEqual(["Alpha 05"]);
    expect(linesIn(lines, { brand: "fxa", search: "06" })).toEqual([]);
  });
});

describe("what is left", () => {
  it.each([
    [[], "Ready to check"],
    [["design"], "Only the design is missing"],
    [["figures"], "Only the figures are missing"],
    [["design", "text"], "Text and design are missing"],
    [["text", "photos", "figures", "design"], "Text, photos, figures and design are missing"],
  ] as const)("%j is %j", (lacks, words) => {
    expect(leftWords(lacks)).toBe(words);
  });
});

it("the address keeps the state and the brand, as today's links have them", () => {
  for (const query of [
    { state: "work", brand: "" },
    { state: "", brand: "lumora" },
    { state: "down", brand: "lumora" },
    { state: "", brand: "" },
  ] as const) {
    const params = Object.fromEntries(new URL(boardHref(query), "https://a.example").searchParams);
    expect(parseBrochuresQuery(params)).toEqual(query);
  }
});
