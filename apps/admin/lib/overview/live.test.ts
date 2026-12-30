import { describe, expect, it } from "vitest";
import type { CarSide } from "../cars/directory";
import { EVERYTHING, scopeOf } from "../cars/directory";
import { liveView, type LiveOpens } from "./live";

const FROM = Date.parse("2026-12-29T11:00:00Z");
const at = (hour: number) => new Date(FROM + hour * 3_600_000).toISOString();
const row = (hour: number, brand_id: string, model_id: string, opens: number) => ({
  at: at(hour).replace("Z", "+00:00"),
  brand_id,
  model_id,
  opens,
});
const side = (brandKey: string, market: string): CarSide => ({
  id: "car-1",
  brandKey,
  modelKey: "m1",
  markets: [market],
  brandName: brandKey,
  modelName: "Alpha",
  brand: { slug: "fxa", name: "Fixture A" },
});
const SIDES = [side("fxa", "QX"), side("fxa-qy", "QY")];
const DATA: LiveOpens = {
  hours_from: at(0),
  newest: at(23),
  minutes: [row(22.5, "fxa", "m1", 2), row(23, "other", "m-9", 1)],
  hours: [row(0, "fxa", "m1", 3), row(23, "fxa-qy", "m1", 4), row(23, "other", "m-9", 5)],
};

describe("right now", () => {
  it("counts the hour and the day, with every hour there, and one car once for all its markets", () => {
    const view = liveView(DATA, scopeOf(SIDES, EVERYTHING).has, SIDES);
    expect([view.lastHour, view.lastDay, view.hours.length]).toEqual([3, 12, 24]);
    expect([view.hours[0]?.opens, view.hours[1]?.opens, view.hours[23]?.opens]).toEqual([3, 0, 9]);
    expect(view.top.map((c) => [c.car, c.name, c.brand, c.opens])).toEqual([
      ["car-1", "Alpha", "Fixture A", 7],
      ["other/m-9", "M 9", "Other", 5],
    ]);
  });

  it("follows the market, but the last visitor is on any car", () => {
    const view = liveView(DATA, scopeOf(SIDES, { ...EVERYTHING, market: "QX" }).has, SIDES);
    expect([view.lastHour, view.lastDay, view.newest]).toEqual([2, 3, at(23)]);
  });
});
