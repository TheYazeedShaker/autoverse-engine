// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelFacts } from "../lib/showroom/range";
import {
  COMPACT_ATTRIBUTE,
  COMPACT_STORAGE_KEY,
  COMPACT_VIEW_SCRIPT,
} from "../lib/showroom/compact-script";
import { CardChevron } from "./compact-view";
import { RangeExplorer } from "./range-explorer";

// The compact view's state: the pill moves every card, a chevron moves one, and the visit keeps the
// pill's choice. What a shut card shows is VehicleCard's own test.

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

const facts = (id: string, fuel: string): ModelFacts => ({
  id,
  names: { en: id, ar: id },
  body: "suv",
  fuel,
  drives: ["awd"],
  seats: ["5"],
  powerHp: 300,
  accelS: 6,
});

const range = (compactView: boolean, lang: "en" | "ar" = "en") =>
  render(
    <RangeExplorer
      lang={lang}
      locale="ar-EG"
      numberingSystem="latn"
      compactView={compactView}
      facets={[
        {
          key: "fuel",
          options: ["ev", "petrol"].map((v) => ({ value: v, label: { en: v, ar: v }, count: 1 })),
        },
      ]}
      header={<h1>The Range</h1>}
      sections={[facts("Alpha", "ev"), facts("Beta", "petrol")].map((f) => ({
        facts: f,
        node: <CardChevron cardId={f.id} name={f.id} controls="x" lang={lang} />,
      }))}
    />,
  );

const pill = () => screen.getByRole("button", { name: "Compact view" });
const shown = () =>
  [...document.querySelectorAll("[data-card-toggle]")].map((e) => e.getAttribute("aria-label"));

describe("compact view", () => {
  it("starts with every card open; the pill shuts them all and opens them again", async () => {
    range(true);
    expect(pill().getAttribute("aria-pressed")).toBe("false");
    expect(shown()).toEqual(["Hide details: Alpha", "Hide details: Beta"]);
    await userEvent.click(pill());
    expect(pill().getAttribute("aria-pressed")).toBe("true");
    expect(shown()).toEqual(["Show details: Alpha", "Show details: Beta"]);
    await userEvent.click(pill());
    expect(shown()).toEqual(["Hide details: Alpha", "Hide details: Beta"]);
  });

  it("a chevron changes its own card, until the pill is pressed again", async () => {
    range(true);
    await userEvent.click(pill());
    await userEvent.click(screen.getByRole("button", { name: "Show details: Beta" }));
    expect(shown()).toEqual(["Show details: Alpha", "Hide details: Beta"]);
    expect(pill().getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(pill());
    await userEvent.click(pill());
    expect(shown()).toEqual(["Show details: Alpha", "Show details: Beta"]);
  });

  it("keeps a card's state while a filter hides and brings it back", async () => {
    range(true);
    await userEvent.click(screen.getByRole("button", { name: "Hide details: Alpha" }));
    const petrol = screen.getByRole("button", { name: /^petrol/ });
    await userEvent.click(petrol);
    expect(shown()).toEqual(["Hide details: Beta"]);
    await userEvent.click(petrol);
    expect(shown()).toEqual(["Show details: Alpha", "Hide details: Beta"]);
  });

  it("is remembered for the visit, both ways", async () => {
    range(true);
    await userEvent.click(pill());
    cleanup();
    range(true);
    expect(shown()).toEqual(["Show details: Alpha", "Show details: Beta"]);
    await userEvent.click(pill());
    expect(sessionStorage.getItem(COMPACT_STORAGE_KEY)).toBe("0");
    cleanup();
    range(true);
    expect(pill().getAttribute("aria-pressed")).toBe("false");
  });

  it("a returning visitor's cards are drawn shut before the page's scripts run, then can be opened", async () => {
    const mark = () => document.documentElement.hasAttribute(COMPACT_ATTRIBUTE);
    const early = () => new Function(COMPACT_VIEW_SCRIPT)();
    early();
    expect(mark()).toBe(false);
    sessionStorage.setItem(COMPACT_STORAGE_KEY, "0");
    early();
    expect(mark()).toBe(false);
    sessionStorage.setItem(COMPACT_STORAGE_KEY, "1");
    early();
    expect(mark()).toBe(true);
    range(true);
    // The chevrons have taken over: the mark would keep a card opened alone looking shut.
    expect(shown()).toEqual(["Show details: Alpha", "Show details: Beta"]);
    expect(mark()).toBe(false);
  });

  it("works where storage is refused", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("refused");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("refused");
    });
    range(true);
    await userEvent.click(pill());
    expect(shown()).toEqual(["Show details: Alpha", "Show details: Beta"]);
  });

  it("off: no pill, no chevron, whatever the visit had chosen", () => {
    sessionStorage.setItem(COMPACT_STORAGE_KEY, "1");
    range(false);
    expect(screen.queryByRole("button", { name: "Compact view" })).toBeNull();
    expect(shown()).toEqual([]);
  });

  it("speaks Arabic", () => {
    range(true, "ar");
    expect(screen.getByRole("button", { name: "عرض مختصر" })).toBeTruthy();
    expect(shown()).toEqual(["إخفاء التفاصيل: Alpha", "إخفاء التفاصيل: Beta"]);
  });
});
