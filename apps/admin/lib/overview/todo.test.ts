import { describe, expect, it } from "vitest";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import type { CatalogueCar } from "../../app/catalogue/groups";
import type { ClientRow } from "../../app/clients/read";
import type { LeadFigures, LeadRow } from "../../app/leads/rows";
import type { PictureRow } from "../../app/protection/model";
import { PLATFORM_ROLES } from "../auth/roles";
import { AREA_OF, linesFor, LISTS, listFor, mostUsed, type Facts } from "./todo";

const car = (id: string, more: Partial<CatalogueCar>) =>
  ({ id, name: id, brandName: "FXA", needs: [], used: 0, sides: [], ...more }) as CatalogueCar;
const client = (name: string, more: Partial<ClientRow>) =>
  ({
    org_id: `id-${name}`,
    name,
    kind: "client",
    brand_ids: [],
    subscription_status: "active",
    renews_on: null,
    ends_on: null,
    trial_ends_on: null,
    ...more,
  }) as ClientRow;
const picture = (brandName: string, state: PictureRow["state"]) =>
  ({ brandName, state }) as PictureRow;
const longest = {
  name: "Fixture Person",
  brand: { name: "FXA" },
  car: { name: "Alpha" },
  type: "test_drive",
  city: "Fixture City",
  at: "2026-12-23T10:00:00Z",
} as LeadRow;
const leads: LeadFigures = {
  waiting: 1,
  oldestDays: 6,
  longest,
  lastWeek: 1,
  lastWeekTestDrives: 1,
  lastMonth: 1,
  all: 1,
  since: longest.at,
};
const FACTS: Facts = {
  today: "2026-12-29",
  leads,
  clients: [
    client("Open", { subscription_status: "trial" }),
    client("Later", { ends_on: "2027-02-01" }),
    client("Soon", { subscription_status: "trial", trial_ends_on: "2027-01-02" }),
    client("Far", { renews_on: "2027-12-01" }),
  ],
  cars: [
    car("a", { needs: ["price", "client"] }),
    car("b", { needs: ["price", "broken"] }),
    car("c", { needs: ["arabic"] }),
  ],
  pictures: [
    picture("One", "not"),
    picture("One", "not"),
    picture("Two", "protected"),
    picture("Six", "unknown"),
  ],
  newSites: ["news.example.test"],
};

describe("the lists", () => {
  it("ask a role only for what it may read", () => {
    const matrix = readRoleMatrix();
    for (const role of PLATFORM_ROLES)
      for (const line of LISTS[role])
        expect(mayAccess(matrix, role, AREA_OF[line], "r"), `${role}: ${line}`).toBe(true);
  });

  it("are the person's own, whatever the address asks, except for an owner", () => {
    expect(listFor("superadmin", "sales")).toBe("sales");
    expect(listFor("superadmin", "nobody")).toBe("superadmin");
    expect(listFor("superadmin", undefined)).toBe("superadmin");
    expect(listFor("sales", "superadmin")).toBe("sales");
  });

  it("count, name and link each thing", () => {
    const by = Object.fromEntries(linesFor("ops", FACTS).map((l) => [l.key, l]));
    expect(by.waiting).toMatchObject({
      count: 1,
      title: "Lead waiting for a first call",
      detail: "FXA Alpha, test drive, Fixture City, since 23 Dec 2026",
      href: "/leads?status=new",
    });
    expect(by.openTrial).toMatchObject({
      count: 1,
      detail: "Open, until you end it",
      href: "/clients?client=id-Open",
    });
    expect(by.ending).toMatchObject({ count: 2, href: "/clients?show=ending" });
    expect(by.ending?.detail).toMatch(/^First: Soon\. Ends 2 Jan 2027/);
    expect(by.price).toMatchObject({
      count: 2,
      detail: "1 have a price",
      href: "/catalogue?need=price",
    });
    expect(by.broken).toMatchObject({ count: 1, detail: "FXA b", href: "/catalogue?car=b" });
    expect(by.client).toMatchObject({ count: 1, href: "/catalogue?car=a" });
    expect(by.pictures).toMatchObject({
      count: 2,
      detail: "One",
      href: "/protection?view=cars&show=no",
    });
    expect(by.websites).toMatchObject({
      count: 1,
      title: "Website to check",
      href: "/distribution?show=new",
    });
    expect(JSON.stringify(by)).not.toContain("Fixture Person");
  });

  it("have no line for what is done or wasn't given", () => {
    const nothing = {
      today: "2026-12-29",
      leads: null,
      clients: null,
      cars: null,
      pictures: null,
      newSites: null,
    };
    for (const role of PLATFORM_ROLES) expect(linesFor(role, nothing)).toEqual([]);
    expect(linesFor("sales", { ...FACTS, cars: [], leads: null }).map((l) => l.key)).toEqual([
      "ending",
    ]);
  });
});

it("the most used cars are six at most, and never one nobody used", () => {
  const cars = [3, 9, 0, 4, 5, 6, 7, 8].map((used, i) => car(`c${i}`, { used }));
  expect(mostUsed(cars).map((c) => c.used)).toEqual([9, 8, 7, 6, 5, 4]);
  expect(mostUsed([car("x", { used: null })])).toEqual([]);
});
