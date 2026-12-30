import { describe, expect, it, vi } from "vitest";
import { answerBrochures, OPEN_LIST } from "../../e2e/fake-stack/brochures.mjs";
import { brochureSite, OpenList, readOpenList } from "../../lib/brochures/open-list";
import type { BrochureRow } from "../../lib/brochures/read";
import type { CarSide } from "../../lib/cars/directory";
import { inFilter } from "./line";
import { linesOf, type Sources } from "./model";
import { parseBrochuresQuery } from "./query";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

const ID = (n: number) => `ca400000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const KES = { slug: "kestrane", name: "Kestrane" };
const LUM = { slug: "lumora", name: "Lumora" };
const side = (n: number, brandKey: string, market: string | null, brand = LUM): CarSide => ({
  id: ID(n),
  brandKey,
  modelKey: `car-${n}`,
  markets: market === null ? [] : [market],
  brandName: brandKey,
  modelName: `Car ${n}`,
  brand,
});
const rows = answerBrochures("normal", {}, true).body as BrochureRow[];
const from = (more: Partial<Sources> = {}): Sources => ({
  rows,
  open: OpenList.parse(OPEN_LIST).brochures,
  cars: [
    { id: ID(1), name: "K 9", brand: KES },
    { id: ID(2), name: "Vela 3", brand: LUM },
    { id: ID(3), name: "Orin Hybrid", brand: LUM },
    { id: ID(4), name: "Orin Electric", brand: LUM },
  ],
  sides: [
    side(1, "kestrane", "QX", KES),
    side(2, "lumora", "QX"),
    side(2, "lumora-qy", "QY"),
    side(3, "lumora", null),
  ],
  linked: true,
  market: null,
  site: "https://brochures.example.test",
  admin: "https://admin.example.test",
  editor: true,
  visits: new Map([["/brands/fxa-qx/alpha-01", 210]]),
  used: null,
  ...more,
});
const say = (more?: Partial<Sources>) =>
  linesOf(from(more)).map((l) =>
    [l.name, l.market ?? "-", l.state, l.missing, l.edit?.label ?? "-", l.visits ?? "-"].join(
      " | ",
    ),
  );
const line = (name: string, market: string | null, more?: Partial<Sources>) => {
  const found = linesOf(from(more)).find((l) => l.name === name && l.market === market);
  if (!found) throw new Error(`no line for ${name}`);
  return found;
};

describe("the lines", () => {
  it("are what needs finishing, then what is live, taken down and not started", () => {
    expect(say()).toEqual([
      "K 9 | QX | published | New version: text, figures | Continue ↗ | 0",
      "Vela 3 | QY | work | Photos, design | Continue ↗ | -",
      "Stray 9 | QX | published | Nothing | - | 0",
      "Vela 3 | QX | published | Nothing | Continue ↗ | 210",
      "Lone 1 | QY | published | Nothing | - | 0",
      "K 9 | QY | down | Design | Continue ↗ | -",
      "Orin Electric | - | none | Everything | - | -",
      "Orin Hybrid | - | none | Everything | Start ↗ | -",
    ]);
  });

  it("say both when a page of the site's own files has a new version", () => {
    expect(line("K 9", "QX")).toMatchObject({
      earlier: true,
      work: true,
      detail: "2 sections without a headline · 1 figure to confirm",
      openHref: "https://brochures.example.test/brands/kestrane-qx/car-1",
      edit: { href: "https://admin.example.test/admin/brochures#/kestrane/models/car-1" },
    });
    expect(line("Vela 3", "QX")).toMatchObject({ earlier: false, changed: true, work: false });
  });

  it("filter by market, and by state with a live page's new version in both", () => {
    expect(linesOf(from({ market: "QY" })).map((l) => l.name)).toEqual(["Vela 3", "Lone 1", "K 9"]);
    const k9 = line("K 9", "QX");
    expect((["", "published", "work", "none"] as const).map((f) => inFilter(k9, f))).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it("put the most used cars first among the ones nobody started", () => {
    const used = new Map([["lumora/car-3", 9]]);
    expect(
      say({ used })
        .slice(-2)
        .map((l) => l.split(" |")[0]),
    ).toEqual(["Orin Hybrid", "Orin Electric"]);
  });

  it("offer a reader the draft and never a start, and no link without its setting or area", () => {
    expect(line("Vela 3", "QY", { editor: false }).edit?.label).toBe("See the draft ↗");
    expect(line("Orin Hybrid", null, { editor: false }).edit).toBeNull();
    const bare = linesOf(from({ site: null, admin: null, linked: false, visits: null }));
    expect(
      bare.filter((l) => l.openHref || l.edit || l.carHref || l.brandHref || l.visitsHref),
    ).toEqual([]);
    expect(bare.every((l) => l.visits === null)).toBe(true);
  });
});

describe("the site's own list", () => {
  const none = (n: number, market: string, brand_key: string): BrochureRow => ({
    ...rows[4]!,
    model_id: ID(n),
    market_code: market,
    brand_key,
    model_key: `car-${n}`,
    page_model: `car-${n}`,
  });
  const entry = (brand: string, model: string, market: string) => ({
    brand,
    model,
    market,
    address: `/brands/${brand}/${model}`,
  });

  it("puts a page on its car though the database has the car in another market only", () => {
    const lines = linesOf(
      from({ rows: [none(2, "QX", "lumora")], open: [entry("lumora-qy", "car-2", "QY")] }),
    );
    expect(lines.map((l) => [l.name, l.market, l.state, l.edit?.label])).toEqual([
      ["Vela 3", "QY", "published", undefined],
      ["Vela 3", "QX", "none", "Start ↗"],
    ]);
  });

  it("never offers a start for a car it shows live, whichever of its brand's ids the car is under", () => {
    const [only, ...more] = linesOf(
      from({ rows: [none(2, "QY", "lumora-qy")], open: [entry("lumora-qy", "car-2", "QY")] }),
    );
    expect([only?.state, only?.edit, more.length]).toEqual(["published", null, 0]);
  });

  it("isn't put on another brand's car of the same name", () => {
    const lines = linesOf(
      from({ rows: [none(2, "QX", "lumora")], open: [entry("solo-qx", "car-2", "QX")] }),
    );
    expect(lines.map((l) => [l.name, l.state, l.carHref !== null])).toEqual([
      ["Car 2", "published", false],
      ["Vela 3", "none", true],
    ]);
  });

  it("is read from an https address, and a wrong or failed answer isn't used", async () => {
    const sites = ["https://a.example/x", "http://a.example", "nonsense", ""];
    expect(sites.map((v) => brochureSite(v))).toEqual(["https://a.example", null, null, null]);
    const log = vi.fn();
    vi.stubEnv("ADMIN_SHOWCASE_URL", "");
    expect(await readOpenList(log)).toBe("not_connected");
    vi.stubEnv("ADMIN_SHOWCASE_URL", "https://brochures.example.test");
    const answers = (body: unknown, status = 200) =>
      vi.stubGlobal(
        "fetch",
        vi.fn(() => Promise.resolve(Response.json(body, { status }))),
      );
    answers(OPEN_LIST);
    expect(await readOpenList(log)).toHaveLength(2);
    answers({
      list: 1,
      brochures: [{ ...OPEN_LIST.brochures[0], address: "https://evil.example" }],
    });
    expect(await readOpenList(log)).toBeNull();
    answers({ error: "Password required" }, 401);
    expect(await readOpenList(log)).toBeNull();
    expect(log.mock.calls.map((call) => (call[2] as { reason: string }).reason)).toEqual([
      "shape",
      "http_401",
    ]);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});

it("the address keeps only what the page knows", () => {
  expect(parseBrochuresQuery({ state: "work", brand: "lumora" })).toEqual({
    state: "work",
    brand: "lumora",
  });
  expect(parseBrochuresQuery({ state: "x", brand: "<b>" })).toEqual({ state: "", brand: "" });
});
