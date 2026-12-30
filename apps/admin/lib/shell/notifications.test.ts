import { expect, expectTypeOf, it, vi } from "vitest";
import {
  NOTIFICATIONS_MAX,
  type NotificationRow as DbRow,
} from "../../../../packages/engine-core/src/database.notifications.types";
import type { StaffArea } from "../auth/roles";
import { NOTIFICATIONS_READ, toNotices, type NotificationRow } from "./notifications";

vi.mock("server-only", () => ({}));

const NOW = new Date("2026-12-30T12:00:00Z");
const ROW: NotificationRow = {
  key: "lead_new:older-12",
  kind: "lead_new",
  at: "2026-12-30T10:00:00Z",
  urgent: false,
  read: false,
  lead: "older-12",
  model_id: null,
  brand: "Lumora",
  car: "Vela 3",
  market: "QX",
  lead_type: "test_drive",
  city: "Fixture City",
  org_id: null,
  client: null,
  tokens_left: null,
  until: null,
  renews: null,
  invoice_number: null,
  changed_since: null,
};
const all: ReadonlySet<StaffArea> = new Set(["leads", "finance", "clients", "catalogue"]);
const one = (over: Partial<NotificationRow>, open = all) =>
  toNotices([{ ...ROW, ...over }], open, NOW)[0]!;

it("has the database's columns and limit", () => {
  expectTypeOf<Omit<NotificationRow, "lead_type">>().toEqualTypeOf<Omit<DbRow, "lead_type">>();
  expect(NOTIFICATIONS_READ).toBe(NOTIFICATIONS_MAX);
});

it("says the car, the kind and the city of a lead, and opens it", () => {
  expect(one({})).toMatchObject({
    title: "New lead: Lumora Vela 3",
    note: "Test drive · Fixture City · QX · 2h ago",
    href: "/leads?lead=older-12",
  });
  // A name that starts with the brand's isn't said twice, and a lead can name no car.
  expect(one({ car: "Lumora Vela 3" }).title).toBe("New lead: Lumora Vela 3");
  expect(one({ kind: "lead_waiting", car: null }).title).toBe(
    "Waiting more than a day for a call: Lumora",
  );
});

it("says until when only where there is a day, and that a trial's tokens don't renew", () => {
  const tokens = { kind: "tokens_low", client: "One", tokens_left: 1180, org_id: "o" } as const;
  expect(one({ ...tokens, until: "2027-01-09", renews: true }).note).toMatch(
    /^1,180 left until 9 Jan/,
  );
  expect(one({ ...tokens, renews: false }).note).toMatch(/^1,180 left · a trial's/);
  expect(one({ ...tokens, kind: "tokens_out", until: "2027-01-09", renews: true }).note).toMatch(
    /^New ones come after 9 Jan/,
  );
});

it("links only to a page the person can open", () => {
  expect(one({}, new Set()).href).toBeNull();
  expect(
    one({ kind: "invoice_late", key: "invoice_late:abc", invoice_number: "NM-1", client: "One" }),
  ).toMatchObject({ title: "Invoice NM-1 is late", href: "/finance?invoice=abc" });
});
