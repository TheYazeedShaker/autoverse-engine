import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fixtureAccounts } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";

// The fake stack refuses a column no migration grants by name, with PostgREST's error, so a read
// outside the grants fails the browser and integration tests too, as it fails on the live project.

let stack: FakeStack;
let url: string;
let token: string;
let id: string;

beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
  const ops = fixtureAccounts().find((a) => a.profile?.platform_role === "ops" && a.profile.active);
  if (!ops) throw new Error("no active ops fixture");
  id = ops.id;
  token = stack.mintToken({ sub: id, role: "authenticated", aal: "aal2" });
});
afterAll(() => stack.close());

async function get(path: string, bearer: string | null = token) {
  const res = await fetch(`${url}${path}`, {
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
  });
  return { status: res.status, body: (await res.json()) as unknown };
}

const denied = (table: string) => ({
  code: "42501",
  details: null,
  hint: null,
  message: `permission denied for table ${table}`,
});

describe("the fake stack refuses what the migrations don't grant", () => {
  it("answers the guard's read, which is granted", async () => {
    const r = await get(`/rest/v1/profiles?select=platform_role,display_name&id=eq.${id}&limit=1`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual([expect.objectContaining({ platform_role: "ops" })]);
  });

  it("refuses an ungranted column, selected, filtered on or ordered by, and *", async () => {
    for (const q of [
      `select=created_at&id=eq.${id}`,
      `select=platform_role,created_at&id=eq.${id}`,
      `select=*&id=eq.${id}`,
      `select=platform_role&created_at=gte.2026-01-01&id=eq.${id}`,
      `select=platform_role&id=eq.${id}&order=created_at.desc`,
    ]) {
      expect(await get(`/rest/v1/profiles?${q}`), q).toEqual({
        status: 403,
        body: denied("profiles"),
      });
    }
  });

  it("refuses the markets read outside market_code", async () => {
    expect((await get("/rest/v1/brand_markets?select=market_code&limit=1000")).status).toBe(200);
    for (const q of ["select=currency", "select=market_code&live=eq.true"]) {
      expect(await get(`/rest/v1/brand_markets?${q}`), q).toEqual({
        status: 403,
        body: denied("brand_markets"),
      });
    }
  });

  it("runs staff_role_for for authenticated, which has EXECUTE by name, and refuses anon", async () => {
    const call = (bearer: string) =>
      fetch(`${url}/rest/v1/rpc/staff_role_for`, {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: JSON.stringify({ p_area: "leads", p_access: "r" }),
      });
    expect((await call(token)).status).toBe(200);
    // A signed token whose role is anon: past the missing-token check, refused at EXECUTE.
    const anon = await call(stack.mintToken({ sub: id, role: "anon", aal: "aal2" }));
    expect({ status: anon.status, body: (await anon.json()) as unknown }).toEqual({
      status: 401,
      body: {
        code: "42501",
        details: null,
        hint: null,
        message: "permission denied for function staff_role_for",
      },
    });
  });

  it("refuses anon, which no migration grants either table, with 401", async () => {
    expect(await get(`/rest/v1/profiles?select=platform_role&id=eq.${id}`, null)).toEqual({
      status: 401,
      body: denied("profiles"),
    });
    expect(await get("/rest/v1/brand_markets?select=market_code", null)).toEqual({
      status: 401,
      body: denied("brand_markets"),
    });
  });
});
