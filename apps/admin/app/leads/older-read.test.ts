// The older leads read against the contract fake, as each person: who gets rows, that what comes
// back is masked, and that a mask that isn't one is refused. The types and limits are pinned to
// engine-core's hand-written copy of A8's migration.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  LEGACY_LEADS_MAX_LIMIT,
  LEGACY_LEADS_MAX_OFFSET,
  READ_RPC_MAX_DAYS,
  type LegacyLeadRow,
} from "../../../../packages/engine-core/src/database.read-rpcs.types";
import type { LeadStatus as EngineLeadStatus } from "../../../../packages/engine-core/src/database.types";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { legacyLeads } from "../../e2e/fake-stack/legacy-leads.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import type { LeadStatus } from "./lead-words";
import { OLDER_MAX_DAYS, OLDER_MAX_OFFSET, OLDER_PAGE_SIZE, parseOlderQuery } from "./older-query";
import { MASKED_EMAIL, MASKED_PHONE, readOlderLeads, type OlderLead } from "./older-read";

let stack: FakeStack;
let url: string;
beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
});
afterAll(() => stack.close());
beforeEach(() => session.control(url, "reset"));

async function readAs(email: string, params: Record<string, string> = {}, aal2 = true) {
  const jar = await (aal2 ? session.signInWithTotp : session.signIn)(url, email);
  const log = vi.fn();
  const query = parseOlderQuery(params, new Date());
  const result = await readOlderLeads(session.sessionClient(url, jar), query, log);
  return { result, log };
}

describe("the contract with A8's migration", () => {
  it("has engine-core's row, statuses and limits", () => {
    expectTypeOf<OlderLead>().toEqualTypeOf<LegacyLeadRow>();
    expectTypeOf<LeadStatus>().toEqualTypeOf<EngineLeadStatus>();
    expect(OLDER_MAX_DAYS).toBe(READ_RPC_MAX_DAYS.admin_legacy_leads);
    expect(OLDER_MAX_OFFSET).toBe(LEGACY_LEADS_MAX_OFFSET);
    expect(OLDER_PAGE_SIZE).toBeLessThanOrEqual(LEGACY_LEADS_MAX_LIMIT);
  });

  it("accepts the masks the migration's test expects, and no full value", () => {
    const sql = readFileSync(
      new URL("../../../../supabase/tests/0035_leads_expand.test.sql", import.meta.url),
      "utf8",
    );
    for (const mask of ["+*******01", "*******02", "*********"]) {
      expect(sql).toContain(mask);
      expect(mask).toMatch(MASKED_PHONE);
    }
    expect("f***@***.com").toMatch(MASKED_EMAIL);
    for (const raw of ["+999100200300", "12345", "+******0301", "*******"])
      expect(raw).not.toMatch(MASKED_PHONE);
    for (const raw of ["a@example.test", "a***@example.test", "ab***@***.com"])
      expect(raw).not.toMatch(MASKED_EMAIL);
  });
});

describe("who reads older leads", () => {
  it.each(ROLE_ORDER)("%s: as the role table says", async (role) => {
    const { result } = await readAs(staffEmail(role));
    const allowed = ["superadmin", "ops", "sales", "marketing"].includes(role);
    expect(result.kind).toBe(allowed ? "ok" : "refused");
  });

  it("nobody before the second sign-in step", async () => {
    const { result, log } = await readAs(staffEmail("superadmin"), {}, false);
    expect(result).toEqual({ kind: "refused" });
    expect(log).toHaveBeenCalledWith("warn", "older_leads_failed", {
      reason: "refused",
      code: "42501",
    });
  });
});

describe("what comes back", () => {
  it("one page, newest first, with the total, and no full phone, email or note", async () => {
    const { result, log } = await readAs(staffEmail("superadmin"));
    if (result.kind !== "ok") throw new Error(result.kind);
    expect(result.leads).toHaveLength(OLDER_PAGE_SIZE);
    expect(result.total).toBe(legacyLeads().length);
    expect(result.leads[0]?.full_name).toBe("Fixture Person 01");
    const everything = JSON.stringify([result, log.mock.calls]);
    for (const raw of legacyLeads()) {
      expect(everything).not.toContain(raw.phone);
      if (raw.email) expect(everything).not.toContain(raw.email);
      if (raw.notes) expect(everything).not.toContain(raw.notes);
    }
    // The log says how many, never who.
    expect(log.mock.calls).toEqual([["info", "older_leads_read", { rows: OLDER_PAGE_SIZE }]]);
  });

  it("the next page and one brand", async () => {
    const second = await readAs(staffEmail("ops"), { page: "2" });
    expect(second.result).toMatchObject({ kind: "ok", total: legacyLeads().length });
    const brand = await readAs(staffEmail("ops"), { brand: "fixture-brand-b" });
    if (brand.result.kind !== "ok") throw new Error(brand.result.kind);
    expect(new Set(brand.result.leads.map((l) => l.brand_id))).toEqual(
      new Set(["fixture-brand-b"]),
    );
  });

  it("refuses a page whose phone isn't masked, and doesn't log it", async () => {
    await session.control(url, "legacy-leads", { mode: "unmasked" });
    const { result, log } = await readAs(staffEmail("superadmin"));
    expect(result).toEqual({ kind: "failed" });
    expect(log.mock.calls).toEqual([["error", "older_leads_failed", { reason: "shape" }]]);
  });

  it("says it failed when the database does", async () => {
    await session.control(url, "legacy-leads", { mode: "down" });
    const { result, log } = await readAs(staffEmail("ops"));
    expect(result).toEqual({ kind: "failed" });
    expect(log).toHaveBeenCalledWith("error", "older_leads_failed", {
      reason: "lookup_failed",
      code: "XX000",
    });
  });
});
