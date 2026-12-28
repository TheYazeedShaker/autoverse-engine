import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

const one = (value: string | number | null) => toCsv(["Name"], [[value]]).split("\r\n")[1];

describe("the export file", () => {
  it.each([
    '=HYPERLINK("https://evil.example","x")',
    "+999100200300",
    "-2+3",
    "@SUM(A1)",
    "  =1+1",
    "\t=1+1",
    "\r=1+1",
    "\n=1+1",
    "＝1+1",
  ])("makes %j plain text", (value) => {
    expect(one(value) ?? toCsv(["Name"], [[value]])).toMatch(/^"'/);
  });

  it("leaves ordinary values alone, Arabic included", () => {
    expect(one("Fixture Person")).toBe('"Fixture Person"');
    expect(one("شخص تجريبي")).toBe('"شخص تجريبي"');
    expect(one(-3)).toBe('"-3"');
    expect(one(null)).toBe('""');
  });

  it("can't be broken out of by a quote, a comma or a line break", () => {
    expect(toCsv(["A", "B"], [['x","=1+1', "line\nbreak, comma"]])).toBe(
      '\uFEFF"A","B"\r\n"x"",""=1+1","line\nbreak, comma"\r\n',
    );
  });
});
