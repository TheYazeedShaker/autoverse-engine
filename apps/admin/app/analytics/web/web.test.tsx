// @vitest-environment node
// The Analytics page's second tab: the period in Cairo time, the settings, the four fixed queries, what the
// rows become, and what a failure does. PostHog is the contract fake (e2e/fake-stack/page-visits.mjs); the
// SQL itself runs only in PostHog.
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QUERY_KEY, QUERY_PROJECT } from "../../../e2e/fake-stack/page-visits.mjs";
import { createFakeStack, type FakeStack } from "../../../e2e/fake-stack/server.mjs";
import * as session from "../../../e2e/fake-stack/session";
import { parseAnalyticsQuery } from "../query";
import { audienceOf, buttonsOf, leadsTo, pageOf, pagesOf, sectionsOf } from "./figures";
import { QUERIES, readWebRows, webConfig, WebReadError, type WebRows } from "./posthog";
import { EVERYTHING, scopeOf, directoryOf, type CarSide } from "../../../lib/cars/directory";
import { pageCars } from "./page-cars";
import { startOfDay, windowOf } from "./window";

vi.mock("server-only", () => ({}));
// Next's cache needs a running Next: here it only runs the function (e2e/page-visits.spec.ts has the real one).
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

let stack: FakeStack;
let url: string;
beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
});
afterAll(() => stack.close());
beforeEach(async () => {
  await session.control(url, "reset");
  vi.unstubAllEnvs();
});

const query = (from: string, to: string) =>
  parseAnalyticsQuery({ from, to }, new Date("2026-12-29T10:00:00Z"));
const window = windowOf(query("2026-12-20", "2026-12-26"));
const config = () => ({ host: url, project: QUERY_PROJECT, key: QUERY_KEY });
const asked = () => stack.state.log.filter((r) => r.path.includes("/query/")).length;

describe("the period", () => {
  it("is Cairo's days, winter and summer, through both clock changes", () => {
    expect(window).toEqual({
      before: "2026-12-12T22:00:00.000Z",
      from: "2026-12-19T22:00:00.000Z",
      until: "2026-12-26T22:00:00.000Z",
    });
    expect(startOfDay("2026-07-01")).toBe("2026-06-30T21:00:00.000Z");
    // The last Friday of April begins at 01:00; the last Thursday of October has 25 hours.
    expect(startOfDay("2026-04-24")).toBe("2026-04-23T22:00:00.000Z");
    expect(startOfDay("2026-10-30")).toBe("2026-10-29T22:00:00.000Z");
  });
});

describe("the settings", () => {
  const env = (more: Record<string, string>) => webConfig(more as unknown as NodeJS.ProcessEnv);
  const both = { POSTHOG_QUERY_API_KEY: "phx_a", POSTHOG_QUERY_PROJECT_ID: "7" };

  it("connect only with a personal key and a project number, over https", () => {
    expect(env(both)).toEqual({ host: "https://eu.posthog.com", project: "7", key: "phx_a" });
    expect(env({})).toBeNull();
    expect(env({ ...both, POSTHOG_QUERY_API_KEY: "phc_public" })).toBeNull();
    expect(env({ ...both, POSTHOG_QUERY_PROJECT_ID: "7/../8" })).toBeNull();
    expect(env({ ...both, POSTHOG_QUERY_HOST: "http://posthog.example" })).toBeNull();
    expect(env({ ...both, POSTHOG_QUERY_HOST: "https://x.example/path?" })).toBeNull();
  });
});

describe("the queries", () => {
  it.each(Object.entries(QUERIES))(
    "%s only reads these pages' events in the two periods",
    (_n, q) => {
      const sql = q(window);
      expect(sql).toContain("properties.site = 'showcase'");
      expect(sql).toContain("timestamp >= toDateTime('2026-12-12 22:00:00', 'UTC')");
      expect(sql).toContain("timestamp < toDateTime('2026-12-26 22:00:00', 'UTC')");
      expect(sql).toMatch(/LIMIT \d+$/);
      // The brand's label can be left over from an earlier brochure: never read.
      expect(sql).not.toContain("properties.brand");
    },
  );

  it("take nothing but a moment on the hour", () => {
    expect(() => QUERIES.admin_page_visits({ ...window, from: "x') OR 1=1 --" })).toThrow();
  });
});

describe("the reads", () => {
  it("ask four times, once each", async () => {
    const rows = await readWebRows(config(), window);
    expect(asked()).toBe(4);
    expect(rows.admin_page_visits.length).toBeGreaterThan(5);
  });

  it("fail with a reason that never holds the key", async () => {
    const wrong = await readWebRows({ ...config(), key: "phx_wrong" }, window).catch((e) => e);
    expect(wrong).toBeInstanceOf(WebReadError);
    expect(wrong.reason).toBe("http_401");
    expect(JSON.stringify([wrong, String(wrong), wrong.stack])).not.toContain("phx_");
  });

  it("leave PostHog alone for a minute after a failure, and say nothing is connected without a key", async () => {
    const { readWebVisits } = await import("./cached");
    const log = vi.fn();
    vi.stubEnv("POSTHOG_QUERY_API_KEY", "");
    expect(await readWebVisits(window, log)).toBe("not_connected");
    vi.stubEnv("POSTHOG_QUERY_API_KEY", QUERY_KEY);
    vi.stubEnv("POSTHOG_QUERY_PROJECT_ID", QUERY_PROJECT);
    vi.stubEnv("POSTHOG_QUERY_HOST", url);
    // Two people at once share one set of queries.
    const both = await Promise.all([readWebVisits(window, log), readWebVisits(window, log)]);
    expect(both[0]).toMatchObject({ rows: { admin_page_visits: expect.any(Array) } });
    expect(asked()).toBe(4);
    await session.control(url, "page-visits", { mode: "down" });
    expect(await readWebVisits(window, log)).toBeNull();
    const after = asked();
    expect(await readWebVisits(window, log)).toBeNull();
    expect(asked()).toBe(after);
    expect(log.mock.calls).toEqual([
      ["error", "web_visits_read_failed", { source: expect.any(String), reason: "http_500" }],
    ]);
  });
});

const all = { sides: [], scope: scopeOf([], EVERYTHING), directory: directoryOf([], true) };

describe("whose page it is", () => {
  const side = (id: string, brandKey: string, modelKey: string, market: string): CarSide => ({
    id,
    brandKey,
    modelKey,
    market,
    brandName: brandKey,
    modelName: modelKey,
    brand: { slug: "fxa", name: "Fixture A" },
  });
  const sides = [
    side("1", "fxa", "alpha_01", "QX"),
    side("1", "fxa-y", "alpha_01", "QY"),
    side("2", "fxa", "beta", "QX"),
    { ...side("3", "other", "beta", "QX"), brand: { slug: "other", name: "Other" } },
  ];
  const of = (market: string) =>
    pageCars(sides, scopeOf(sides, { ...EVERYTHING, market }), directoryOf(sides, true));

  it("is read from the address, however its short name is written", () => {
    expect(of("QY")("brochure", "/brands/fxa/alpha-01")).toEqual({
      inScope: true, // sold in both
      carHref: "/catalogue?car=1",
      brandHref: "/catalogue?brand=fxa",
    });
    expect(of("QY")("brochure", "/brands/fxa/beta").inScope).toBe(false);
    expect(of("QY")("brochure", "/brands/fxa").inScope).toBe(true);
    expect(of("QX")("showroom", "/brochure/alpha-01").carHref).toBe("/catalogue?car=1");
  });

  it("is nobody's when the address doesn't say, or fits two cars", () => {
    for (const path of ["/", "/brochure/beta", "/brands/fxa/new", "/brands/nobody/beta"])
      expect(of("QX")("showroom", path)).toMatchObject({ inScope: null, carHref: null });
  });
});

describe("the figures", () => {
  let rows: WebRows;
  beforeAll(async () => {
    await session.control(url, "reset");
    rows = await readWebRows(config(), window);
  });

  it("name a page from its address, and leave out what isn't one", () => {
    expect(pageOf("brochure", "/brands/fxa-qx/alpha-01", null)).toEqual({
      name: "Alpha 01",
      detail: "FXA QX",
    });
    expect(pageOf("brochure", "/brands/fxa-qx", "Left over")).toEqual({
      name: "FXA QX",
      detail: "Brand page",
    });
    expect(pageOf("showroom", "/", "Left over")?.name).toBe("Showroom");
    for (const path of ["/brands/a/b/c", "/brochure", "/constructor", ""])
      expect(pageOf("showroom", path, null)).toBeNull();
  });

  it("keep a page type's own totals, which its pages don't add up to", () => {
    const { now, pages, visitsChange } = pagesOf("brochure", rows.admin_page_visits, true);
    expect(now).toMatchObject({ visits: 340, visitors: 300 });
    expect(visitsChange).toEqual({ kind: "up", percent: 36 });
    expect(pages.map((p) => [p.name, p.visits, p.change?.kind])).toEqual([
      ["ALPHA 1", 210, "up"],
      ["Beta 9", 100, "up"],
      ["FXA QX", 80, "new"],
    ]);
    // A period before that began before the recording is no comparison.
    expect(pagesOf("brochure", rows.admin_page_visits, false).visitsChange).toEqual({
      kind: "partial",
    });
    expect(pagesOf("showroom", [], true)).toMatchObject({ now: { visits: 0 }, pages: [] });
  });

  it("give each section its share of the visits", () => {
    expect(sectionsOf("brochure", rows.admin_page_sections, 340)).toEqual([
      { name: "Hero", visits: 338, share: 99.4 },
      { name: "Gallery", visits: 170, share: 50 },
    ]);
    expect(sectionsOf("brochure", rows.admin_page_sections, 0)[0]?.share).toBeNull();
  });

  it("say where a button leads, without a number, an address or what follows the path", () => {
    expect(buttonsOf(rows.admin_page_buttons, true)).toMatchObject([
      { label: "Test drive", to: "dealer.example/book", now: 40, before: 20 },
      { label: "Phone", to: "A phone call", now: 14 },
      { label: "Whatsapp", to: "WhatsApp", now: 6 },
      { label: "Register interest", to: "Stays on the page", now: 5 },
    ]);
    expect(leadsTo("mailto:someone@dealer.example")).toBe("An email");
    expect(["javascript:alert(1)", "nonsense"].map(leadsTo)).toEqual([
      "Another address",
      "Another address",
    ]);
    expect(leadsTo(`https://x.example/${"a".repeat(500)}`).length).toBeLessThan(90);
  });

  it("put visits that don't name a country last, and none at all when no visit does", () => {
    expect(audienceOf("country", rows.admin_page_audience).map((c) => c.name)).toEqual([
      "QA",
      "EG",
      "",
    ]);
    expect(audienceOf("country", [["country ", 30]])).toEqual([]);
  });

  it("draw a page with no number, address or key in it", async () => {
    const { Figures } = await import("./web-visits");
    const html = renderToStaticMarkup(
      <Figures rows={rows} query={query("2026-12-20", "2026-12-26")} view={all} />,
    );
    expect(html).toContain("ALPHA 1");
    expect(html).toContain("Up 36% vs the previous 7 days");
    expect(html).not.toMatch(/000000000041|Fixture\+Person|phx_|<script/);
    expect(
      renderToStaticMarkup(
        <Figures rows={rows} query={query("2026-12-01", "2026-12-26")} view={all} />,
      ),
    ).toContain("No full comparison");
  });
});
