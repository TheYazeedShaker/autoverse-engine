import { describe, expect, it } from "vitest";
import type { CarSide } from "../../lib/cars/directory";
import type { LeadListRow } from "./inbox/inbox-read";
import type { OlderLead } from "./older-read";
import { NO_FILTERS } from "./query";
import {
  aboutThem,
  figuresOf,
  inMarket,
  matches,
  newestFirst,
  optionsOf,
  rowMaker,
  type LeadRow,
} from "./rows";

// One brand the configurator holds twice, once for each market, and its car sold in both.
const FXA = { slug: "fxa", name: "FXA" };
const side = (brandKey: string, market: string, n: number, modelName: string): CarSide => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  brandKey,
  modelKey: modelName.toLowerCase().replace(" ", "-"),
  markets: [market],
  brandName: FXA.name,
  modelName,
  brand: FXA,
});
const SIDES = [
  side("fxa", "QX", 1, "Alpha One"),
  side("fxa-y", "QY", 1, "Alpha One"),
  side("fxa", "QX", 2, "Alpha Two"),
];

const older = (more: Partial<OlderLead>): OlderLead => ({
  source: "legacy-configurator",
  legacy_id: "7",
  created_at: "2026-12-20T10:00:00Z",
  brand_id: "fxa",
  model_id: "alpha-one",
  trim_name: null,
  colour: null,
  type: "test_drive",
  status: "new",
  legacy_kind: "test_drive",
  legacy_status: "new",
  full_name: "Fixture Person",
  phone_masked: "+*******01",
  email_masked: null,
  city: null,
  preferred_date: null,
  source_host: null,
  has_notes: false,
  consent_recorded: false,
  total_count: 1,
  ...more,
});
const fresh = (more: Partial<LeadListRow>): LeadListRow => ({
  id: "l1",
  created_at: "2026-12-27T10:00:00Z",
  full_name: "Fixture Lead",
  phone_masked: "+*******02",
  city: null,
  type: "quote",
  status: "contacted",
  market_code: "QY",
  brand_name: "fxa",
  model_name: "Alpha one",
  source: null,
  ...more,
});
const make = rowMaker(SIDES, true);

describe("the two kinds of lead", () => {
  it("end at the same brand and car, whichever side or name they came with", () => {
    const rows = [
      make.fromOlder(older({})),
      make.fromOlder(older({ brand_id: "fxa-y" })),
      make.fromNew(fresh({})),
    ];
    expect(new Set(rows.map((r) => r.brand.value))).toEqual(new Set(["fxa"]));
    expect(new Set(rows.map((r) => r.car?.value))).toEqual(new Set([SIDES[0]!.id]));
    expect(rows.map((r) => r.market)).toEqual(["QX", "QY", "QY"]);
    expect(rows[2]!.car?.href).toBe(`/catalogue?car=${SIDES[0]!.id}`);
  });

  it("belong to the brand's side in their own market, or to every side when none is there", () => {
    const keys = (market_code: string) => make.fromNew(fresh({ market_code })).brandKeys;
    expect(keys("QX")).toEqual(["fxa"]);
    expect(keys("QY")).toEqual(["fxa-y"]);
    expect(keys("QZ")).toEqual(["fxa", "fxa-y"]);
  });

  it("aren't linked to a car nobody knows, or to pages the person can't open", () => {
    const gone = make.fromNew(fresh({ brand_name: "Gone Cars", model_name: "K 9" }));
    expect([gone.brand, gone.car]).toEqual([
      { value: "gone-cars", name: "Gone Cars", href: null },
      { value: "gone-cars/k-9", name: "K 9", href: null },
    ]);
    const blind = rowMaker(SIDES, false);
    for (const row of [blind.fromNew(fresh({})), blind.fromOlder(older({}))])
      expect([row.brand.href, row.car?.href]).toEqual([null, null]);
    // Without the Catalogue the lead is still there, in the configurator's own words.
    expect(rowMaker([], false).fromOlder(older({}))).toMatchObject({
      market: null,
      brandKeys: ["fxa"],
    });
  });

  it("only a new lead opens", () => {
    expect([make.fromNew(fresh({})).id, make.fromOlder(older({})).id]).toEqual(["l1", null]);
  });
});

describe("the filters", () => {
  const rows: LeadRow[] = [
    make.fromOlder(older({ legacy_id: "1" })),
    make.fromOlder(older({ legacy_id: "2", brand_id: "fxa-y", status: "closed" })),
    make.fromOlder(older({ legacy_id: "3", brand_id: "gone", model_id: "car", type: null })),
    make.fromNew(fresh({ id: "4" })),
  ];
  const keys = (keep: (r: LeadRow) => boolean) => rows.filter(keep).map((r) => r.key);

  it("keep a lead whose market isn't known", () => {
    expect(keys((r) => inMarket(r, "QX"))).toEqual(["older 1", "older 3"]);
    expect(keys((r) => inMarket(r, null))).toHaveLength(4);
  });

  it("find a brand by the Catalogue's name for it, or one side by the configurator's id", () => {
    const by = (brand: string) => keys(aboutThem(SIDES, { brand, car: null }));
    expect(by("fxa")).toEqual(["older 1", "older 2", "4"]);
    expect(by("fxa-y")).toEqual(["older 2", "4"]);
    expect(by("gone")).toEqual(["older 3"]);
  });

  it("find a car by its id or by the configurator's own two", () => {
    for (const car of [SIDES[0]!.id, "fxa/alpha-one"])
      expect(keys(aboutThem(SIDES, { brand: null, car }))).toEqual(["older 1", "older 2", "4"]);
    expect(keys(aboutThem(SIDES, { brand: null, car: "gone/car" }))).toEqual(["older 3"]);
  });

  it("match type and status in both", () => {
    expect(keys((r) => matches(r, { ...NO_FILTERS, status: "closed" }))).toEqual(["older 2"]);
    expect(keys((r) => matches(r, { ...NO_FILTERS, type: "quote" }))).toEqual(["4"]);
  });

  it("offer each brand and car once", () => {
    expect(
      optionsOf(rows)
        .brands.map((o) => o.value)
        .sort(),
    ).toEqual(["fxa", "gone"]);
    expect(optionsOf(rows).cars.map((o) => o.label)).toContain("FXA Alpha One");
    expect(optionsOf(rows).cars).toHaveLength(2);
  });
});

it("counts who waits, for how long, and the last seven days", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  const rows = [make.fromOlder(older({})), make.fromNew(fresh({}))];
  expect(figuresOf(rows, now)).toEqual({
    waiting: 1,
    oldestDays: 8,
    longest: rows[0],
    lastWeek: 1,
    lastWeekTestDrives: 0,
    lastMonth: 2,
    thisMonth: 2,
    monthBefore: 0,
    all: 2,
    since: "2026-12-20T10:00:00Z",
  });
  expect(newestFirst(rows)[0]!.id).toBe("l1");
  expect(figuresOf([], now)).toMatchObject({ waiting: 0, oldestDays: null, since: null });
});

it("counts a month in Cairo's days, and the one before it whole", () => {
  const at = (when: string) => ({ ...make.fromNew(fresh({})), at: when });
  const figures = figuresOf(
    // 23:30 on 30 November UTC is already December there.
    [
      "2026-12-20T10:00:00Z",
      "2026-11-30T23:30:00Z",
      "2026-11-30T10:00:00Z",
      "2026-10-31T10:00:00Z",
    ].map(at),
    Date.parse("2026-12-28T12:00:00Z"),
  );
  expect([figures.thisMonth, figures.monthBefore]).toEqual([2, 1]);
});
