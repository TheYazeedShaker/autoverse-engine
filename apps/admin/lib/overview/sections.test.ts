// The Overview's Alerts and Recent activity (A6): who gets a section, what a database without the
// functions does, and the change log in words. The reads run with the real Supabase client against the
// contract fake; which rows and words a role gets is the database's (supabase/tests/0041).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import type { StaffMember } from "../auth/decide";
import { readSections, type Change } from "./sections";
import { ago, changeLine, clip, clockOrDay } from "./words";

const COOKIE = "sb-fixture-auth-token";
const matrix = readRoleMatrix();
let stack: FakeStack;
let url: string;

beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
});
afterAll(() => stack.close());
beforeEach(() => session.control(url, "reset"));

async function read(role: string) {
  const email = staffEmail(role);
  const jar = await session.signInWithTotp(url, email, COOKIE);
  const staff = { userId: session.account(email).id, role, name: "Fixture" } as StaffMember;
  const log = vi.fn();
  const before = stack.state.log.length;
  const sections = await readSections(session.sessionClient(url, jar, COOKIE), staff, log);
  const calls = stack.state.log.slice(before).map((r) => r.path.replace("/rest/v1/rpc/", ""));
  return { sections, log, calls };
}

describe("the two sections", () => {
  it.each(ROLE_ORDER)(
    "give %s only what the role table allows, and ask for nothing else",
    async (role) => {
      const { sections, calls } = await read(role);
      const system = mayAccess(matrix, role, "system", "r");
      expect(sections.alerts.state).toBe(system ? "ok" : "hidden");
      expect(calls.includes("admin_ops_alerts")).toBe(system);
      expect(sections.changes.state).toBe("ok"); // every role reads the change log; the rows differ
    },
  );

  it("are hidden, not failed, when the database doesn't have the functions", async () => {
    await session.control(url, "overview", { sections: "missing" });
    const { sections, log } = await read("superadmin");
    expect(sections).toEqual({ alerts: { state: "hidden" }, changes: { state: "hidden" } });
    expect(log).toHaveBeenCalledWith("warn", "overview_read_missing", { source: "alerts" });
    expect(log.mock.calls.filter(([level]) => level === "error")).toEqual([]);
  });

  it("are failed when the reads fail, and empty when there is nothing", async () => {
    await session.control(url, "overview", { sections: "down" });
    expect((await read("ops")).sections).toEqual({
      alerts: { state: "failed" },
      changes: { state: "failed" },
    });
    await session.control(url, "overview", { sections: "empty" });
    expect((await read("ops")).sections).toEqual({
      alerts: { state: "ok", data: [] },
      changes: { state: "ok", data: [] },
    });
  });
});

describe("a change in words", () => {
  const row = (more: Partial<Change>): Change => ({
    id: 1,
    at: "2026-01-01T10:00:00Z",
    area: "catalogue",
    actor: "00000000-0000-4000-8000-000000000001",
    actor_id: "00000000-0000-4000-8000-000000000001",
    actor_name: null,
    action: "update",
    target: "t",
    entity_type: "public.models",
    entity_id: "00000000-0000-4000-8000-000000000009",
    entity_label: null,
    before: { deleted_at: null },
    after: { deleted_at: null },
    ...more,
  });

  it("says who, when it may, and never shows an id", () => {
    expect(changeLine(row({ actor_name: "Fixture" })).who).toBe("Fixture");
    expect(changeLine(row({ actor: "server", actor_id: null })).who).toBe("System");
    const line = changeLine(row({}));
    expect(line).toEqual({ who: "Staff member", what: "Changed a model", where: null });
    expect(JSON.stringify(line)).not.toContain("0000");
  });

  it("names a lead's reveal and export, without the lead's id", () => {
    const lead = { area: "leads", entity_type: "public.leads", before: null, after: null } as const;
    const reveal = changeLine(row({ ...lead, action: "lead.reveal_phone", target: "0000" }));
    expect(reveal).toMatchObject({ what: "Revealed a lead's phone", where: null });
    const file = changeLine(row({ ...lead, action: "lead.export", target: "3 people" }));
    expect(file).toMatchObject({ what: "Exported leads", where: "3 people" });
  });

  it("tells a delete and a restore from a change", () => {
    const gone = { deleted_at: "2026-01-01T00:00:00Z" };
    expect(changeLine(row({ after: gone })).what).toBe("Deleted a model");
    expect(changeLine(row({ before: gone })).what).toBe("Restored a model");
    expect(changeLine(row({ action: "delete", after: null })).what).toBe("Removed a model");
    expect(changeLine(row({ action: "insert", before: null })).what).toBe("Added a model");
  });

  it("names a thing it doesn't know plainly, and a key that is words", () => {
    expect(changeLine(row({ entity_type: "public.new_table" })).what).toBe("Changed a record");
    expect(
      changeLine(row({ entity_type: "app_auth.role_area_access", entity_id: "read_only:leads" }))
        .where,
    ).toBe("read only · leads");
    expect(changeLine(row({ entity_type: "public.configurator_configs" })).what).toBe(
      "Changed configurator settings",
    );
  });

  it("keeps an Nmesis row's own words", () => {
    const old = row({ area: null, actor: "Someone", action: "Prices saved", target: "x" });
    expect(changeLine(old)).toEqual({ who: "Someone", what: "Prices saved", where: "x" });
  });

  it("cuts a long text at a word", () => {
    expect(clip("Short.")).toBe("Short.");
    expect(clip("word ".repeat(60))).toBe(`${"word ".repeat(35)}word…`);
    expect(clip("x".repeat(300)).length).toBeLessThanOrEqual(181);
  });

  it("writes times in Cairo", () => {
    const now = new Date("2026-01-02T10:00:00Z");
    expect(clockOrDay("2026-01-02T08:41:00Z", now)).toBe("10:41");
    expect(clockOrDay("2026-01-01T21:59:00Z", now)).toBe("1 Jan");
    expect(clockOrDay("2025-01-02T08:41:00Z", now)).toBe("2 Jan");
    expect(
      [
        "2026-01-02T10:00:30Z",
        "2026-01-02T09:48:00Z",
        "2026-01-02T07:00:00Z",
        "2025-12-31T10:00:00Z",
      ].map((at) => ago(at, now)),
    ).toEqual(["just now", "12m ago", "3h ago", "31 Dec"]);
  });
});
