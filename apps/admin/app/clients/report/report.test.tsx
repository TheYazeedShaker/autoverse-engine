// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { daysIn, pickMonth } from "./month";
import { Report } from "./report";
import type { CarFigures, Figures, NgenFigures, ReportToCheck } from "./shape";
import { against, isRest, LENGTHS, monthsOf, named, soFar, storyOf } from "./story";
import { openEmail, standingOf, whyNot } from "./view";

afterEach(cleanup);

const MONTH = "2027-01-01";
const LEFT = 690;
const car = (model: string, used: number, over = {}) => ({
  brand: "fxa",
  model,
  name: `Fixture ${model}`,
  market: "eg",
  used,
  used_before: null,
  seconds: 100,
  test_drives: 0,
  colour: null,
  ...over,
});
const full: CarFigures = {
  used: 1284,
  used_before: 1088,
  seen: 3905,
  seconds: 126.2,
  seconds_before: 118,
  test_drives: 26,
  test_drives_before: 19,
  list: [
    car("Terra", 700, { used_before: 500 }),
    car("One", 584, { used_before: 12, market: "ae" }),
  ],
  days: Array.from({ length: 31 }, (_, i) => i + 1),
  days_before: Array.from({ length: 31 }, () => 7),
  countries: { EG: 700, AE: 500, other: 84 },
  cities: { "Cairo, EG": 600, other: 684 },
  sites: { "www.fixture.test": 1284 },
  devices: { phone: 642, desktop: 642 },
  colours: { "desert-sand": 30, Desert_Sand: 10, other: 3 },
  trims: { premium: 9 },
};
const quiet: CarFigures = {
  used: 37,
  used_before: 52,
  seen: 1410,
  seconds: 100,
  seconds_before: 104,
  test_drives: 0,
  test_drives_before: 1,
  list: [car("Terra", 21), car("One", 16)],
};
const ngen: NgenFigures = {
  pictures: 212,
  pictures_before: 148,
  tokens: 4310,
  people: 6,
  cars: { Terra: 131, One: 81 },
  days: Array.from({ length: 31 }, () => 6),
  left: LEFT,
  used: 4310,
  period_to: "2027-02-13",
};
const of = (cars: CarFigures | null, n: NgenFigures | null = null): Figures => ({
  format: 1,
  cars,
  ngen: n,
});

describe("the month", () => {
  it("is the last one that is over, unless the address has another with a report", () => {
    expect(pickMonth(undefined, "2027-02-01")).toEqual({
      month: "2027-01",
      earlier: "2026-12",
      later: "2027-02",
    });
    expect(pickMonth("2026-12", "2027-02-01").month).toBe("2026-12");
    expect(pickMonth("2027-02", "2027-02-01")).toMatchObject({ month: "2027-02", later: null });
    for (const wrong of ["2027-03", "2026-10", "2027-13", "x", ["2026-12"], null])
      expect(pickMonth(wrong, "2027-02-01").month).toBe("2027-01");
    expect(pickMonth("2026-11", "2027-02-01").earlier).toBeNull();
  });
  it("has its own number of days", () =>
    expect(["2027-01-01", "2027-02-01", "2028-02-01"].map(daysIn)).toEqual([31, 28, 29]));
});

describe("a comparison", () => {
  it.each([
    [118, 100, "18% more than in December"],
    [94, 100, "6% fewer than in December"],
    [1001, 1000, "about the same as in December"],
    [5, 5, "the same as in December"],
    // Never in percent under 50: 2 to 4 would read as +100%.
    [4, 2, "2 more than in December"],
    [90, 49, "41 more than in December"],
    [37, 52, "15 fewer than in December"],
    [0, 3, "3 fewer than in December"],
  ])("%i after %i: %s", (now, before, words) =>
    expect(against(now, before, monthsOf(MONTH))?.words).toBe(words),
  );
  it("isn't made with a month that wasn't recorded", () =>
    expect(against(5, null, monthsOf(MONTH))).toBeNull());
  it("is a day against a day when the months aren't equally long", () => {
    const february = monthsOf("2027-02-01");
    expect(against(2800, 3100, february)).toEqual({
      words: "about the same per day as in January",
      way: "same",
    });
    expect(against(3100, 3100, february)?.words).toBe("11% more per day than in January");
    expect(against(10, 12, february)?.words).toBe("2 fewer than in January");
  });
});

describe("what the report says", () => {
  it("opens with the visits, then the most used car and the requests", () => {
    const s = storyOf(MONTH, of(full));
    expect(s.title).toBe("1,284 visits used your cars in January, 18% more than in December");
    expect(s.lead).toBe(
      "Fixture Terra in Egypt was used most. You got 26 test-drive requests, 7 more than in December.",
    );
    expect(s.subject).toBe("January: 1,284 visits used your cars, 18% more than in December");
    expect(s.lines).toEqual([
      "Fixture Terra in Egypt was used most, in 700 visits.",
      "You got 26 test-drive requests, 7 more than in December.",
    ]);
    expect(s.kpis.map((k) => [k.value, k.meta])).toEqual([
      ["1,284", "18% more than in December"],
      ["3,905", "about 1 in 3 used one"],
      ["2 min 6 s", "8 s longer than in December"],
      ["26", "7 more than in December"],
    ]);
  });

  it("says a quiet month is one, without a percentage or a colour", () => {
    const s = storyOf(MONTH, of(quiet));
    expect(s.title).toBe("A quiet January: 37 visits used your cars");
    expect(s.subject).toBe("January: 37 visits used your cars");
    expect(s.lead).toBe("In December, 52 visits used your cars.");
    expect(JSON.stringify([s.title, s.lead, s.lines, s.kpis[0]?.value])).not.toContain("%");
    expect(s.kpis.every((k) => k.tone === undefined)).toBe(true);
    expect(storyOf(MONTH, of({ ...quiet, used: 0, used_before: 0, list: null })).title).toBe(
      "A quiet January: no visit used your cars",
    );
  });

  it("is about the team's pictures when there is no car, or when nobody used one", () => {
    const s = storyOf(MONTH, of(null, ngen));
    expect(s.title).toBe("Your team made 212 pictures in January, 43% more than in December");
    expect(s.lead).toBe(
      "Terra is in the most pictures. 690 tokens were left when this report was made.",
    );
    expect(s.lines).toEqual(["Terra is in the most pictures."]);
    const both = storyOf(MONTH, of({ ...quiet, used: 0, list: null }, ngen));
    expect(both.title).toContain("212 pictures");
    expect(both.lines).toEqual(["Terra is in the most pictures.", "No visit used your cars."]);
    expect(storyOf(MONTH, of(full, ngen)).title).toContain("1,284 visits");
    expect(storyOf(MONTH, of(null)).title).toBe("Nothing was recorded in January");
  });

  it("names no most used car when two are equal, or there is only one", () => {
    const list = [car("Terra", 10), car("One", 10)];
    expect(storyOf(MONTH, of({ ...full, list })).lead).not.toContain("most");
    expect(storyOf(MONTH, of({ ...full, list: list.slice(1) })).lead).not.toContain("most");
  });

  it("says a brand once when the car's own name starts with it", () => {
    const named = (name: string) =>
      storyOf(MONTH, of({ ...full, list: [car("a", 9, { name }), car("b", 1)] })).lead;
    expect(named("Lumora Lumora 5")).toContain("Lumora 5 was used most.");
    expect(named("Lumora Lumora 5")).not.toContain("Lumora Lumora");
    expect(named("LUMORA Lumora 5")).not.toContain("LUMORA Lumora");
    expect(named("Lumora 55 5")).toContain("Lumora 55 5 was used most.");
  });

  it("keeps an email's lines in the database's limits", () => {
    const name = `Long\u0000\n${"x".repeat(400)}`;
    const s = storyOf(MONTH, of({ ...full, list: [car("a", 9, { name }), car("b", 1)] }, ngen));
    expect(s.lines.length).toBeLessThanOrEqual(LENGTHS.lines);
    for (const line of [s.subject, ...s.lines]) {
      expect(line).not.toMatch(/\p{Cc}/u);
      expect(line.length).toBeLessThanOrEqual(LENGTHS.line);
    }
  });

  it("compares a month that is still running with nothing", () => {
    const s = storyOf(MONTH, soFar(of(full, ngen)));
    expect(JSON.stringify(s)).not.toContain("December");
  });
});

describe("names and their numbers", () => {
  const words = { other: "Others", unknown: "Not known" };
  it("joins two ids that read the same, and keeps the rest last", () => {
    const rows = named(
      { red: 1, "de-ep": 5, "": 4, other: 90, DE_EP: 2, unknown: 1 },
      (id) => id.toLowerCase().replace("_", "-"),
      words,
    );
    expect(rows.map((r) => [r.name, r.n])).toEqual([
      ["de-ep", 7],
      ["red", 1],
      ["Others", 90],
      ["Not known", 5],
    ]);
    expect(rows.filter(isRest)).toHaveLength(2);
  });
  it("folds what is past the first ones", () =>
    expect(named({ a: 3, b: 2, c: 1 }, (x) => x, words, 1).map((r) => [r.name, r.n])).toEqual([
      ["a", 3],
      ["Others", 3],
    ]));
});

describe("the page", () => {
  const show = (figures: Figures, over = {}) =>
    render(
      <Report
        alone
        client="Fixture Motors"
        month={MONTH}
        note={null}
        figures={figures}
        preparedAt="2027-02-03T10:00:00Z"
        {...over}
      />,
    );
  const headings = () => screen.getAllByRole("heading").map((h) => h.textContent);

  it("has every part of a busy month", () => {
    show(of(full, ngen), { note: "First line.\nSecond line." });
    expect(headings()).toEqual([
      "1,284 visits used your cars in January, 18% more than in December",
      "From your Nmesis team",
      "Visits that used a car, day by day",
      "Your cars",
      "Colours people picked",
      "Trims people picked",
      "Where visitors were",
      "Where they found your cars",
      "Test-drive requests",
      "N-Gen",
      "Pictures of each car",
      "How this is counted",
    ]);
    const text = document.body.textContent;
    expect(text).toContain("up 40%");
    expect(text).toContain("was 12");
    expect(text).toContain("Desert Sand40");
    expect(text).toContain("Cairo, Egypt (600)");
    expect(text).toContain("Phone 50% · Desktop 50%");
    expect(text).toContain("690 of 5,000 tokens left");
    expect(text).toContain("Prepared by Nmesis on 3 February 2027");
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("January and of December");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(32);
  });

  it("leaves out what a quiet month can't say, and a service the client doesn't have", () => {
    show(of(quiet));
    expect(headings()).toEqual([
      "A quiet January: 37 visits used your cars",
      "Your cars",
      "Colours, trims and places",
      "Test-drive requests",
      "How this is counted",
    ]);
    expect(document.body.textContent).not.toMatch(/N-Gen|token|\d%/);
    cleanup();
    show(of(null, ngen));
    expect(document.body.textContent).not.toMatch(/visit|test drive|website/i);
    expect(headings()).toContain("Pictures made, day by day");
  });

  it("keeps two cars that read the same apart, and every request", () => {
    const list = ["one", "two"].map((brand, i) =>
      car("X", 60, { brand: `fix-${brand}`, market: null, test_drives: 2 + i }),
    );
    show(of({ ...full, test_drives: 5, list, colours: {}, trims: {} }));
    expect(document.body.textContent).toContain("Fixture X (Fix Two)3");
    expect(document.body.textContent).toContain("Fixture X (Fix One)2");
    expect(screen.getAllByText("Nobody picked one this month.")).toHaveLength(2);
  });

  it("has every day of the longer month", () => {
    show(of({ ...full, days: Array.from({ length: 28 }, () => 1) }), { month: "2027-02-01" });
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(32);
    expect(rows.at(-1)?.textContent).toBe("317");
  });

  it("draws a running month up to today", () => {
    show(soFar(of(full)), { upTo: 3 });
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent).slice(0, 5)).toEqual(["11", "22", "33", "4", "5"]);
  });
});

describe("where a report stands", () => {
  const row = (
    state: "draft" | "sent",
    send_state: "asked" | "taken" | "sent" | "failed" | "unknown" | null,
  ) => ({
    state,
    send_state,
    sent_at: state === "sent" ? "2027-02-03T10:00:00Z" : null,
  });
  it.each([
    [row("draft", null), true, "To check and send", true],
    [row("draft", null), false, "Month not over", false],
    [row("draft", "failed"), true, "Didn't go: send it again", true],
    [row("sent", "sent"), true, "Sent 3 Feb 2027", false],
    // It reached somebody once, so the last one that failed doesn't make it a draft.
    [row("sent", "failed"), true, "Sent 3 Feb 2027", false],
    [row("sent", "taken"), true, "On its way", true],
    [row("sent", "unknown"), true, "Say whether it arrived", true],
    [row("sent", "asked"), true, "Not sent: started, then stopped", true],
  ])("%o, over: %s", (r, over, label, waits) =>
    expect(standingOf(r, over)).toMatchObject({ label, waits }),
  );

  const report = (over: Partial<ReportToCheck> = {}): ReportToCheck => ({
    client: { id: "c", name: "Fixture Motors" },
    month: MONTH,
    ready: true,
    gets_report: true,
    may_change: true,
    note: null,
    state: "draft",
    sent_at: null,
    sent_by: null,
    updated_at: null,
    addresses: ["a@b.test"],
    send: null,
    figures: of(full),
    figures_mark: "m",
    ...over,
  });
  it("says why it can't be sent", () => {
    expect(whyNot(report())).toBeNull();
    expect(whyNot(report({ gets_report: false }))).toContain("plan has no monthly report");
    expect(whyNot(report({ addresses: [] }))).toContain("no email address");
    expect(whyNot(report({ figures: of(null) }))).toContain("nothing to send");
  });
  it("asks a person about an email once the server must be done with it", () => {
    const now = Date.parse("2027-02-03T10:00:00Z");
    const sent = (state: "taken" | "asked" | "sent", ago: number) =>
      openEmail(
        {
          id: "s",
          state,
          sent_to: "a@b.test",
          asked_at: new Date(now - ago).toISOString(),
          finished_at: null,
          link_ends_at: null,
        },
        now,
      )?.state ?? null;
    expect([sent("taken", 1000), sent("taken", 121_000)]).toEqual(["moving", "unknown"]);
    expect([sent("asked", 1000), sent("sent", 1000)]).toEqual(["asked", null]);
  });
});
