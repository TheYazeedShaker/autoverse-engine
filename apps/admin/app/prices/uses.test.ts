import { describe, expect, it } from "vitest";
import { adminClient, adminClients, CLIENT_IDS } from "../../e2e/fake-stack/clients.mjs";
import { adminPlans } from "../../e2e/fake-stack/plans.mjs";
import { PlansDocument } from "../../lib/commercial/plans-read";
import { ClientRecord, ClientRows } from "../clients/read";
import { onPlan } from "../plans/words";
import { clientsOf, exceptionLines, usedFor } from "./uses";

const plans = PlansDocument.parse(adminPlans("finance"));
const rows = ClientRows.parse(adminClients("finance"));
const records = rows
  .filter((r) => r.kind === "client")
  .map((row) => ({
    row,
    record: ClientRecord.parse(adminClient("finance", row.org_id)),
  }));
const names = (key: string, from = records) => clientsOf(key, from).map((c) => c.name);

describe("which clients are on a plan", () => {
  it("are the ones the plan's own number counts, with how a contract stands when it isn't running", () => {
    for (const p of plans.plans) expect(onPlan(p.id, rows)).toHaveLength(p.contracts);
    expect(onPlan("growth", rows)).toContainEqual({
      id: CLIENT_IDS.yearly,
      name: "Fixture Motors",
      note: null,
    });
    expect(onPlan("starter", rows)).toEqual([
      { id: CLIENT_IDS.late, name: "Late Cars", note: "Late paying" },
    ]);
  });
});

describe("where a price is used", () => {
  it("says what it is for, and nothing for one nobody has traced", () => {
    expect(usedFor("invoice_due_days")).toBe("The due date of every new invoice");
    expect(usedFor("extra_configurator.growth")).toMatch(/^Suggested for each car/);
    expect(usedFor("somewhere_new")).toBeNull();
  });

  it("names the clients it is about today, never for a line or a trial that is over", () => {
    expect(names("extra_configurator.growth")).toEqual(["Fixture Motors"]);
    expect(names("extra_configurator.starter")).toEqual([]);
    expect(names("extra_seat")).toEqual([]);
    expect(names("trial_tokens")).toContain("Week Trial Cars");
    const later = records.map((r) => ({ ...r, record: { ...r.record, today: "2099-01-01" } }));
    expect(names("trial_tokens", later)).not.toContain("Week Trial Cars");
    expect(names("topup_packs", later)).toEqual([]);
  });
});

describe("who has an exception", () => {
  it("lists what still counts, beside what the plan says, and a price of its own", () => {
    const lines = exceptionLines(records, plans);
    expect(lines.map((l) => [l.client, l.gets, l.until])).toEqual([
      ["Fixture Motors", "$10,777 a year", "The contract's end"],
      ["Fixture Motors", "9", "No end date"],
    ]);
    expect(lines[0]).toMatchObject({ what: "Price of Growth", instead: "$17,771 a year" });
    expect(lines[1]?.instead).not.toBeNull();
  });

  it("without the plans, keeps the exceptions and compares nothing", () => {
    expect(exceptionLines(records, null)).toEqual([
      expect.objectContaining({ what: "studio.seats", gets: "9", instead: null }),
    ]);
  });
});
