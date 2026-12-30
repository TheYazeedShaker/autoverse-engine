import { describe, expect, it } from "vitest";
import { findPlaces, pagePlaces, RESULTS, type Place } from "./search";

const place = (label: string): Place => ({ key: label, label, note: "Car", href: `/${label}` });
const pages = pagePlaces(["overview", "catalogue", "protection", "changes"], [], "Page");
const cars = ["FXA", "FXA Alpha 05", "FXA Alpha 06", "FXB Été-7", "FXB Alphabet"].map(place);
const found = (typed: string) => findPlaces(pages, cars, typed).map((p) => p.label);

describe("the top bar's search", () => {
  it("has the pages of the person's menu, and not one that is inside another", () => {
    expect(pages.map((p) => p.href)).toEqual(["/", "/catalogue", "/changes"]);
    expect(found("")).toEqual(pages.map((p) => p.label));
  });

  it("puts what begins with the words first, then what holds them", () => {
    expect(found("fxa")).toEqual(["FXA", "FXA Alpha 05", "FXA Alpha 06"]);
    expect(found("alpha")).toEqual(["FXA Alpha 05", "FXA Alpha 06", "FXB Alphabet"]);
    expect(found("06 fxa")).toEqual(["FXA Alpha 06"]);
  });

  it("minds no accent, capital, dash or missing space", () => {
    expect(found("ETE 7")).toEqual(["FXB Été-7"]);
    expect(found("alpha05")).toEqual(["FXA Alpha 05"]);
  });

  it("finds nothing for what isn't there, or for signs only", () => {
    expect(found("zz")).toEqual([]);
    expect(found("//")).toEqual([]);
  });

  it("stops at a short list", () => {
    const many = Array.from({ length: 30 }, (_, i) => place(`FXA ${i}`));
    expect(findPlaces([], many, "fxa")).toHaveLength(RESULTS);
  });
});
