import { describe, expect, it } from "vitest";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import type { NgenClient } from "../../app/analytics/ngen/figures";
import type { Line } from "../../app/brochures/line";
import type { InvoiceRow } from "../../app/finance/read";
import type { CatalogueCar } from "../../app/catalogue/groups";
import type { ClientRow } from "../../app/clients/read";
import type { LeadFigures, LeadRow } from "../../app/leads/rows";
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
const brochure = (name: string, work: boolean) =>
  ({ name, brandName: "FXA", marketName: "QX", work }) as Line;
/** A client's tokens left. */
const having = (left: number) => ({ left });
const ngenClient = (name: string, more: Partial<NgenClient>): NgenClient => ({
  id: `id-${name}`,
  name,
  internal: false,
  status: "trial",
  ends: null,
  week: 70,
  used: 10,
  left: null,
  period_to: null,
  ...more,
});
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
  thisMonth: 1,
  monthBefore: 0,
  all: 1,
  since: longest.at,
};
const invoice = (status: InvoiceRow["status"], due_date: string | null = null) =>
  ({ status, due_date, outstanding: status === "paid" ? 0 : 4321 }) as InvoiceRow;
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
    car("b", { needs: ["price", "broken", "unprotected"] }),
    car("c", { needs: ["arabic"] }),
  ],
  limits: [
    { org_id: "id-Soon", feature_key: "configurator.cars_max", used: 5, allowed: 3 },
    { org_id: "id-Soon", feature_key: "studio.seats", used: 3, allowed: 3 },
    { org_id: "id-Elsewhere", feature_key: "studio.seats", used: 9, allowed: 3 },
  ],
  brochures: [brochure("Alpha", true), brochure("Beta", false)],
  invoices: [
    invoice("draft"),
    invoice("sent", "2026-12-01"),
    invoice("sent", "2027-02-01"),
    invoice("paid", "2026-12-01"),
  ],
  newSites: ["news.example.test"],
  ngen: {
    today: "2026-12-29",
    clients: [
      ngenClient("Slow", { ...having(5000) }),
      ngenClient("Quick", { ...having(60) }),
      ngenClient("Us", { ...having(0), internal: true }),
    ],
    failed: [
      { at: "", client: "", person: "", tool: "", why: "It took too long" },
      { at: "", client: "", person: "", tool: "", why: null },
    ],
    totals: {
      tokens: 0,
      pictures: 80,
      people: 0,
      users: 0,
      failed: 20,
      failedShare: 20,
      asked: 100,
    },
  },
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
      count: 1,
      title: "Car with unprotected pictures",
      detail: "FXA b",
      href: "/catalogue?need=unprotected",
    });
    expect(by.websites).toMatchObject({
      count: 1,
      title: "Website to check",
      href: "/distribution?show=new",
    });
    expect(by.brochures).toBeUndefined();
    expect(linesFor("marketing", FACTS).find((l) => l.key === "brochures")).toMatchObject({
      count: 1,
      title: "Brochure to finish",
      detail: "FXA Alpha, QX",
      href: "/brochures?state=work",
    });
    expect(by.over).toBeUndefined();
    // Only the clients of the market shown, and only what is past its limit.
    expect(linesFor("sales", FACTS).find((l) => l.key === "over")).toEqual({
      key: "over",
      count: 1,
      title: "Client past its plan",
      detail: "Soon: 5 cars online, plan allows 3",
      href: "/clients?client=id-Soon",
    });
    expect(by.invoices).toBeUndefined();
    const theirs = linesFor("finance", FACTS);
    expect(theirs[0]).toEqual({
      key: "invoices",
      count: 2,
      title: "Invoices in draft or late",
      detail: "1 in draft, 1 late, in every market",
      href: "/finance?invoices=todo#invoices",
    });
    expect(by.tokens).toMatchObject({
      count: 1,
      detail: "First: Quick. About 4 Jan 2027",
      href: "/analytics?tab=ngen&client=id-Quick",
    });
    expect(by.unfinished).toMatchObject({
      count: 20,
      detail: "20% of 100 in the last 7 days. Most often: It took too long",
      href: "/analytics?tab=ngen&days=7",
    });
    expect(JSON.stringify(by)).not.toContain("Fixture Person");
  });

  it("have no line for what is done or wasn't given", () => {
    const nothing = {
      today: "2026-12-29",
      leads: null,
      clients: null,
      limits: null,
      cars: null,
      brochures: null,
      invoices: null,
      newSites: null,
      ngen: null,
    };
    for (const role of PLATFORM_ROLES) expect(linesFor(role, nothing)).toEqual([]);
    expect(
      linesFor("sales", { ...FACTS, cars: [], leads: null, ngen: null }).map((l) => l.key),
    ).toEqual(["over", "ending"]);
  });
});

it("the most used cars are six at most, and never one nobody used", () => {
  const cars = [3, 9, 0, 4, 5, 6, 7, 8].map((used, i) => car(`c${i}`, { used }));
  expect(mostUsed(cars).map((c) => c.used)).toEqual([9, 8, 7, 6, 5, 4]);
  expect(mostUsed([car("x", { used: null })])).toEqual([]);
});
