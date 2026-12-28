// The audit trail (A7b): its filters, the read through the real Supabase client against the contract
// fake, and a change's values in words. Which rows a role gets is the database's (supabase/tests/0041).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { A2_MIGRATION } from "../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { changeLine } from "../../lib/overview/words";
import { details } from "./details";
import { changesHref, MAX_DAYS, PAGE_SIZE, parseChangesQuery, RECORDED_AREAS } from "./query";
import { readTrail } from "./read";

const NOW = new Date("2026-06-30T22:30:00Z"); // already 1 July in Cairo
const parse = (params: Record<string, string | string[]>) => parseChangesQuery(params, NOW);

describe("the filters", () => {
  it("start at the last 90 days, counted in Cairo", () => {
    expect(parse({})).toEqual({
      from: "2026-04-03",
      to: "2026-07-01",
      area: null,
      before: null,
      problems: [],
    });
  });

  it("keep what the read accepts, and round-trip through the address", () => {
    const query = parse({ from: "2026-01-01", to: "2026-01-31", area: "staff", before: "120" });
    expect(query).toMatchObject({
      from: "2026-01-01",
      to: "2026-01-31",
      area: "staff",
      before: 120,
    });
    const href = new URL(changesHref(query, 120), "http://x.test");
    expect(parse(Object.fromEntries(href.searchParams))).toEqual(query);
  });

  it.each([
    [{ from: "2026-02-30", to: "2026-03-01" }, ["dates"]],
    [{ from: "2026-01-01" }, ["dates"]],
    [{ from: ["2026-01-01", "x"], to: "2026-01-02" }, ["dates"]],
    [{ from: "2026-03-02", to: "2026-03-01" }, ["dates", "range"]],
    [{ from: "2025-01-01", to: "2026-02-05" }, ["dates", "range"]],
    [{ area: "finance" }, ["area"]],
    [{ area: "someone@example.test" }, ["area"]],
  ])("%j falls back and says so", (params, problems) => {
    expect(parse(params)).toMatchObject({ from: "2026-04-03", to: "2026-07-01", problems });
  });

  it.each(["0", "-1", "1.5", "x", "9999999999999999"])("the row number %s is dropped", (before) => {
    expect(parse({ before }).before).toBeNull();
  });

  it("offers the areas something is recorded under, and the read's own limits", () => {
    const dir = path.dirname(A2_MIGRATION);
    const sql = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => readFileSync(path.join(dir, f), "utf8"))
      .join("\n");
    const areas = [...sql.matchAll(/insert into app_auth\.audited_tables[^;]*;/g)].flatMap((m) =>
      [...m[0].matchAll(/\('[a-z_]+\.[a-z_]+',\s*'([a-z]+)'/g)].map((a) => a[1]),
    );
    expect([...new Set(areas)].sort()).toEqual([...RECORDED_AREAS].sort());
    const read = sql.slice(sql.indexOf("function public.admin_audit_log("));
    expect(read).toContain(`check_read_range(p_from, p_to, ${MAX_DAYS})`);
    expect(PAGE_SIZE + 1).toBeLessThanOrEqual(200);
  });
});

describe("the read", () => {
  const COOKIE = "sb-fixture-auth-token";
  let stack: FakeStack;
  let url: string;
  beforeAll(async () => {
    stack = createFakeStack();
    url = await stack.listen(0);
  });
  afterAll(() => stack.close());
  beforeEach(() => session.control(url, "reset"));

  const read = async (role: string, params: Record<string, string> = {}) => {
    const jar = await session.signInWithTotp(url, staffEmail(role), COOKIE);
    const log = vi.fn();
    const query = parseChangesQuery(params, new Date());
    return { trail: await readTrail(session.sessionClient(url, jar, COOKIE), query, log), log };
  };
  const rowsOf = (trail: Awaited<ReturnType<typeof readTrail>>) =>
    trail.state === "ok" ? trail.rows : [];

  it("gives a page, says there is more, and the next page starts where it ended", async () => {
    const first = (await read("superadmin")).trail;
    expect(first).toMatchObject({ state: "ok", more: true });
    expect(rowsOf(first)).toHaveLength(PAGE_SIZE);
    const last = rowsOf(first).at(-1)!.id;
    const second = (await read("superadmin", { before: String(last) })).trail;
    expect(second).toMatchObject({ state: "ok", more: false });
    expect(rowsOf(second)[0]!.id).toBe(last - 1);
  });

  it("asks for one area, and names the person staff-admin's row is about", async () => {
    const rows = rowsOf((await read("superadmin", { area: "access" })).trail);
    expect(new Set(rows.map((r) => r.area))).toEqual(new Set(["access"]));
    expect(rows.find((r) => r.action === "staff_admin.change_role")?.entity_label).toBe(
      "Fixture sales",
    );
  });

  it("shows a role only what the database gives it", async () => {
    const rows = rowsOf((await read("artist")).trail);
    expect(new Set(rows.map((r) => r.area))).toEqual(new Set(["catalogue"]));
  });

  it("tells missing, failed and empty apart, and logs no row", async () => {
    await session.control(url, "overview", { sections: "missing" });
    expect((await read("ops")).trail).toEqual({ state: "missing" });
    await session.control(url, "overview", { sections: "down" });
    const { trail, log } = await read("ops");
    expect(trail).toEqual({ state: "failed" });
    expect(log.mock.calls).toEqual([
      ["error", "overview_read_failed", { source: "audit_trail", reason: "XX000" }],
    ]);
    await session.control(url, "overview", { sections: "empty" });
    expect((await read("ops")).trail).toEqual({ state: "ok", rows: [], more: false });
  });
});

describe("in words", () => {
  it("a change of values, by their plain names", () => {
    expect(
      details({
        before: { platform_role: "ops", active: true, sale_status: null, brand_id: "a" },
        after: { platform_role: "read_only", active: false, sale_status: "on_sale", brand_id: "b" },
      }),
    ).toEqual(["Role: Operations → Viewer", "Active: yes → no", "Sale status: none → on sale"]);
  });

  it("a value the log doesn't keep is only named; an amount blanked on both sides isn't there", () => {
    expect(
      details({ before: { price: null }, after: { price: null, _changed: ["display_name"] } }),
    ).toEqual(["Also changed: display name"]);
  });

  it("a new or removed row, a list of values and a deletion", () => {
    expect(details({ before: null, after: { role: "sales", active: true } })).toEqual([
      "Role: Sales",
      "Active: yes",
    ]);
    expect(details({ before: { a: { x: 1 } }, after: { a: { x: 2 } } })).toEqual(["A: updated"]);
    expect(details({ before: { deleted_at: null }, after: { deleted_at: "2026-01-01" } })).toEqual(
      [],
    );
    expect(details({ before: null, after: null })).toEqual([]);
  });

  it("staff-admin's rows say what was done and to whom", () => {
    const line = changeLine({
      id: 1,
      at: null,
      area: "access",
      actor: "x",
      actor_id: "x",
      actor_name: "Fixture Owner",
      action: "staff_admin.reset_totp",
      target: null,
      entity_type: "auth.users",
      entity_id: "y",
      entity_label: "Fixture Sales",
      before: null,
      after: null,
    });
    expect(line).toEqual({
      who: "Fixture Owner",
      what: "Reset a person's two-step sign-in",
      where: "Fixture Sales",
    });
  });
});
