import { describe, expect, it } from "vitest";
import type { CarMap } from "../../lib/cars/car-map";
import type { Change } from "../../lib/overview/sections";
import { changeLine } from "../../lib/overview/words";
import { details } from "./details";
import { subjectsOf, type Names } from "./subject";

const brand = { slug: "lumora", name: "Lumora" };
const map: CarMap = {
  state: "ok",
  opens: true,
  cars: [{ id: "car-id", name: "Vela 3", brand }],
  sides: [
    {
      id: "car-id",
      brandKey: "lumora-qx",
      modelKey: "vela",
      markets: ["QX"],
      brandName: "Lumora QX",
      modelName: "Vela 3",
      brand,
    },
  ],
};
const all: Names = { map, linked: true, staff: true, clients: new Map([["org-1", "Fixture Co"]]) };
const none: Names = { map: { state: "hidden" }, linked: false, staff: false, clients: null };
const change = (more: Partial<Change>): Change => ({
  id: 1,
  at: null,
  area: "catalogue",
  actor: null,
  actor_id: null,
  actor_name: null,
  action: "update",
  target: null,
  entity_type: null,
  entity_id: null,
  entity_label: null,
  before: null,
  after: null,
  ...more,
});
const of = (more: Partial<Change>, names = all) =>
  subjectsOf(change(more), changeLine(change(more)), names);

describe("what a change was made to", () => {
  it("a client's brand names both, each with its page", () => {
    const row = {
      area: "clients",
      entity_type: "accounts.organisation_brands",
      entity_id: "org-1:lumora-qx",
    };
    expect(of(row)).toEqual([
      { name: "Fixture Co", href: "/clients?client=org-1" },
      { name: "Lumora", href: "/catalogue?brand=lumora" },
    ]);
    // Nobody may say whose it is: the log's own word stays, and nothing is a link.
    expect(of(row, none)).toEqual([{ name: "lumora-qx", href: null }]);
  });

  it("a car, by its name and market", () => {
    expect(
      of({
        entity_type: "public.configurator_cars",
        after: { model_id: "car-id", market_code: "QX" },
      }),
    ).toEqual([
      { name: "Lumora · Vela 3", href: "/catalogue?car=car-id" },
      { name: "QX", href: null },
    ]);
    const market = {
      entity_type: "public.car_markets",
      after: { model_id: "car-id", market_code: "QX" },
    };
    expect(of(market).map((s) => s.name)).toEqual(["Lumora · Vela 3", "QX"]);
    expect(changeLine(change({ ...market, action: "insert" })).what).toBe("Added a car's market");
    const price = { entity_type: "public.trim_prices", after: { trim_id: "t", market_code: "QX" } };
    expect(of(price)).toEqual([{ name: "QX", href: null }]);
    expect(changeLine(change({ ...price, action: "update" })).what).toBe("Changed a car's price");
    expect(
      of({ entity_type: "public.models", entity_id: "car-id", entity_label: "Lumora · Vela 3" }),
    ).toEqual([{ name: "Lumora · Vela 3", href: "/catalogue?car=car-id" }]);
  });

  it("a person, with a link only for who may open Staff", () => {
    const row = {
      area: "access",
      action: "staff_admin.switch_off",
      entity_type: "auth.users",
      entity_id: "u-1",
      entity_label: "Fixture Sales",
    };
    expect(of(row)).toEqual([{ name: "Fixture Sales", href: "/staff#u-1" }]);
    expect(of(row, none)).toEqual([{ name: "Fixture Sales", href: null }]);
    expect(of({ ...row, entity_label: null })).toEqual([]);
  });

  it("an older row's code: its name, nothing when the sentence said it, else as it is", () => {
    const old = (action: string, target: string) => of({ area: null, action, target });
    expect(old("Car saved", "lumora-qx/vela")).toEqual([
      { name: "Lumora · Vela 3", href: "/catalogue?car=car-id" },
    ]);
    expect(old("Brand saved", "lumora-qx")).toEqual([
      { name: "Lumora", href: "/catalogue?brand=lumora" },
    ]);
    expect(old("Brand kit saved: Fixture One", "fixture-one")).toEqual([]);
    expect(old("Prices saved", "14 rows")).toEqual([{ name: "14 rows", href: null }]);
    expect(old("Something saved", "a-code")).toEqual([{ name: "a-code", href: null }]);
  });
});

it("says stored codes and days in words, and leaves out what only a computer reads", () => {
  expect(
    details({
      before: null,
      after: {
        kind: "exterior_color",
        market_code: "QX",
        order_index: 0,
        published_at: "2026-12-05T10:00:00Z",
        created_at: "2026-12-05T10:00:00Z",
        requested_by: "4600",
      },
    }),
  ).toEqual([
    "Kind: Exterior colour",
    "Market: QX",
    "Place in the order: 1",
    "Published at: 5 Dec 2026",
  ]);
  expect(details({ before: { access: "r" }, after: { access: "rw" } })).toEqual([
    "Access: View → Change",
  ]);
});
