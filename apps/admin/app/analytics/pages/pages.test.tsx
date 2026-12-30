// @vitest-environment node
// "Our pages": the fixed queries, what the rows become, and what is never shown. PostHog is the contract fake
// (e2e/fake-stack/page-visits.mjs); the SQL itself runs only in PostHog.
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { QUERY_KEY, QUERY_PROJECT } from "../../../e2e/fake-stack/page-visits.mjs";
import { createFakeStack, type FakeStack } from "../../../e2e/fake-stack/server.mjs";
import { pagesHref, parseAnalyticsQuery } from "../query";
import { windowOf } from "../web/window";
import { pagesCopy as copy } from "./copy";
import { asWebRows, latestOf, ourPages, pageName } from "./figures";
import type { Chosen } from "./model";
import { OurPagesView } from "./our-pages";
import { latestQuery, PAGE_QUERIES, readPageRows, type PageRows } from "./posthog";
import { chosenPages } from "./tab";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const query = (from: string, to: string) =>
  parseAnalyticsQuery({ from, to }, new Date("2026-12-29T10:00:00Z"));
const WEEK = query("2026-12-20", "2026-12-26");
const window = windowOf(WEEK);

let stack: FakeStack;
let rows: PageRows;
beforeAll(async () => {
  stack = createFakeStack();
  const host = await stack.listen(0);
  rows = await readPageRows({ host, project: QUERY_PROJECT, key: QUERY_KEY }, window);
});
afterAll(() => stack.close());
const of = (chosen: Chosen, q = WEEK) => ourPages(chosen, rows, q);

describe("the queries", () => {
  const all = { ...PAGE_QUERIES, our_pages_latest: latestQuery };
  it.each(Object.entries(all))("%s reads only our labelled pages, and nobody's name", (_n, q) => {
    const sql = q(window);
    expect(sql).toContain("AND grp != ''");
    expect(sql).toContain("LIKE 'localhost%'");
    expect(sql).toContain("LIKE '%ph_debug=%'");
    expect(sql).toContain("timestamp < toDateTime('2026-12-26 22:00:00', 'UTC')");
    expect(sql).toMatch(/LIMIT \d+( BY grp)?$/);
    // The name a link can carry, and what else would say who it was.
    expect(sql).not.toMatch(/recipient|person\.properties|distinct_id|\$ip\b|\$geoip_city/);
    // A tab left open for days is not days of reading.
    if (sql.includes("AS seconds")) expect(sql).toMatch(/> 1800, 1800,/);
    // Pages are told by their labels: no address of ours is written here.
    expect(sql).not.toMatch(/https?:|\.io\b|\.com\b/);
    expect(() => q({ ...window, from: "x') OR 1=1 --" })).toThrow();
  });

  it("gives back neither a visitor nor a visit's id with the latest visits", () => {
    const given = latestQuery(window).split("FROM (")[0];
    expect(given).not.toMatch(/session|person/);
  });
});

describe("the figures", () => {
  it("a group nothing counts is not 0, and one that stopped is", () => {
    const lines = new Map(of("all").groups.map((g) => [g.group, g.figures]));
    expect(lines.get("website")).toBeNull();
    expect(lines.get("pricing")).toMatchObject({
      visits: 0,
      seconds: null,
      lastAt: "2026-12-15T16:03:00.000Z",
    });
    expect(of("website").since).toBeNull();
  });

  it("all are counted by themselves, not added up", () => {
    const { figures } = of("all");
    expect(figures.visits).toBe(900);
    expect(figures).toMatchObject({ seconds: 61.5, measured: 890, openings: 920 });
    expect(figures.phones?.share).toBeCloseTo((30 / 88) * 100);
  });

  it("are compared only when everything in them was counted from the start of the period before", () => {
    expect(of("profile").figures.visitsChange).toEqual({ kind: "up", percent: 24 });
    // From 13 December: every group had begun. A week earlier, the brochures hadn't.
    expect(of("all").figures.visitsChange).toEqual({ kind: "up", percent: 50 });
    const earlier = query("2026-12-14", "2026-12-20");
    expect(of("all", earlier).figures.visitsChange).toEqual({ kind: "partial" });
    expect(of("profile", earlier).figures.visitsChange?.kind).toBe("up");
  });

  it("say since when a group is counted, only when the period began before it", () => {
    const since = (q = WEEK) => of("all", q).groups.find((g) => g.group === "brochures")?.since;
    expect(since()).toBeNull();
    expect(since(query("2026-12-01", "2026-12-26"))).toBe("2026-12-09");
  });

  it("a day before the counting is a gap, a day after it without a visit is 0", () => {
    const days = of("brochures", query("2026-12-08", "2026-12-10")).days;
    expect(days.map((d) => d.now)).toEqual([null, 0, 0]);
    expect(of("profile").days.map((d) => d.now)).toEqual([10, 11, 12, 13, 14, 15, 16]);
  });

  it("name the pages, and leave out what isn't one", () => {
    expect(of("pitch").pages.map((p) => p.name)).toEqual(["The intro", "In full"]);
    expect(pageName("website", "/", null)).toEqual({ name: "Home", detail: null });
    expect(pageName("website", "/de", null)).toEqual({ name: "Home", detail: "German" });
    expect(pageName("website", "/zh/projects/some-car", null)).toEqual({
      name: "Some Car",
      detail: "Projects · Chinese",
    });
    expect(pageName("website", "/design", null)).toEqual({ name: "Design", detail: null });
    for (const bad of ["", "/<b>", "//x.example", "/a%20b"])
      expect(pageName("website", bad, null), bad).toBeNull();
  });

  it("give the profile's sections in reading order, and say when a page doesn't tell", () => {
    expect(of("profile").reach?.map((r) => [r.name, Math.round(r.share)])).toEqual([
      ["Cover", 100],
      ["Contact", 33],
    ]);
    expect(of("pitch").reach).toBeNull();
    expect(of("profile").problems).toBeNull();
    expect(of("pitch").problems).toEqual([{ page: "Pitch: In full", dead: 9, repeated: 2 }]);
  });

  it("join a language's regions, and take a campaign's share of all the visits", () => {
    const { languages, from, campaigns } = of("profile");
    expect(languages.map((l) => [l.name, l.visits])).toEqual([
      ["English", 60],
      ["Arabic", 28],
    ]);
    expect(from.map((f) => f.name)).toEqual(["", "linkedin.com"]);
    expect(campaigns).toEqual([{ name: "december-intro", visits: 9, share: (9 / 88) * 100 }]);
  });

  it("hand the brochures' own table its rows", () => {
    const web = asWebRows(rows.our_pages_totals);
    expect(web[0]).toEqual(["brochure", "now", 340, 300, 120, 90, 60, null]);
    expect(web.map((r) => r[0])).toContain("showroom /");
    expect(web.some((r) => r[0].includes("pitch"))).toBe(false);
  });

  it("the latest visits: time only when measured, how far only when the page says", () => {
    const row = (seconds: number | null, read: number | null) => ({ seconds, read });
    const latest = [
      ["profile", "/profile", "2026-12-26 11:20:00.000", "AE", "Desktop", 1, 412.4, 20, 20],
      ["profile", "/profile", "2026-12-26 08:05:00.000", "", "Mobile", 0, 0, 8, 20],
      ["pitch", "intro", "2026-12-25 10:00:00.000", "EG", "Desktop", 1, 95, 0, 0],
    ] as Parameters<typeof latestOf>[1];
    expect(latestOf("profile", latest)).toMatchObject([row(412.4, 100), row(null, 40)]);
    expect(latestOf("pitch", latest)).toMatchObject([row(95, null)]);
  });
});

describe("the page", () => {
  const draw = (chosen: Chosen, more: Partial<Parameters<typeof OurPagesView>[0]> = {}) =>
    renderToStaticMarkup(
      <OurPagesView
        group={chosen}
        data={of(chosen)}
        days={7}
        hrefOf={(g) => pagesHref(WEEK, {}, g)}
        {...more}
      />,
    );

  it("says what isn't counted, and shows latest visits only when they were given", () => {
    expect(draw("all")).toContain("Not counted yet");
    expect(draw("profile")).not.toContain(copy.opens.title);
    expect(draw("profile", { latest: [] })).toContain(copy.opens.none);
    expect(draw("profile", { latest: null })).toContain("couldn&#x27;t be loaded");
  });

  it("holds no address, number or markup from an event", () => {
    const html = (["all", "profile", "pitch"] as const).map((g) => draw(g)).join("");
    expect(html).not.toMatch(/someone@|Fixture\+Person|<b>odd|phx_/);
  });

  it("opens on all, on a group, or on the brochures for a car's link", () => {
    expect(chosenPages(undefined, WEEK)).toBe("all");
    expect(chosenPages("pitch", WEEK)).toBe("pitch");
    expect(chosenPages("constructor", WEEK)).toBe("all");
    expect(chosenPages(undefined, { brand: "fxa", car: null })).toBe("brochures");
    expect(pagesHref(WEEK, { brand: "fxa" }, "pitch")).not.toContain("brand");
    expect(pagesHref(WEEK, { brand: "fxa" }, "showroom")).toContain("brand=fxa");
  });
});
