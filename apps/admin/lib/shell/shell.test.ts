import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { StaffMember } from "../auth/decide";
import { STAFF_AREAS } from "../auth/roles";
import type { Logger } from "../log";
import { initials } from "./initials";
import { ALL_MARKETS, encodeChoice, parseSubmittedChoice, readChoice } from "./market-choice";
import { MARKET_ROW_LIMIT, marketName, readMarkets } from "./markets";
import { readableAreas } from "./nav";
import { deploymentEnvironment, readSidebarCollapsed, readTheme } from "./preferences";

const ME = "0000000a-0000-4000-8000-000000000001";
const OTHER = "0000000b-0000-4000-8000-000000000002";
// User-assigned ISO codes: nothing here names a real market.
const MARKETS = [{ code: "QX" }, { code: "QY" }];

function capture(): { log: Logger; lines: { level: string; event: string; fields?: object }[] } {
  const lines: { level: string; event: string; fields?: object }[] = [];
  return { lines, log: (level, event, fields) => void lines.push({ level, event, fields }) };
}

/** A query builder that ends in the given answer, whatever is chained on it. */
function answer(result: unknown): unknown {
  const settled = result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  const builder: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => settled.then(ok, fail),
  };
  for (const method of ["select", "limit", "retry", "abortSignal"]) builder[method] = () => builder;
  return builder;
}

function fakeClient(opts: {
  rpc?: (area: string) => unknown;
  table?: () => unknown;
}): SupabaseClient {
  return {
    rpc: (_name: string, args: { p_area: string }) => answer(opts.rpc?.(args.p_area)),
    from: () => answer(opts.table?.()),
  } as unknown as SupabaseClient;
}

describe("the market cookie", () => {
  it("keeps the person's own market", () => {
    expect(readChoice(encodeChoice(ME, "QX"), ME, MARKETS)).toBe("QX");
    expect(readChoice(encodeChoice(ME, ALL_MARKETS), ME, MARKETS)).toBe(ALL_MARKETS);
  });

  it("gives someone else's choice back as All markets", () => {
    expect(readChoice(encodeChoice(OTHER, "QX"), ME, MARKETS)).toBe(ALL_MARKETS);
  });

  it("matches the user id whatever its case", () => {
    expect(readChoice(encodeChoice(ME.toUpperCase(), "QY"), ME, MARKETS)).toBe("QY");
  });

  it("drops a market the database no longer returns", () => {
    expect(readChoice(encodeChoice(ME, "QZ"), ME, MARKETS)).toBe(ALL_MARKETS);
  });

  it("is All markets when the markets couldn't be read", () => {
    expect(readChoice(encodeChoice(ME, "QX"), ME, null)).toBe(ALL_MARKETS);
  });

  it.each([
    undefined,
    "",
    "QX",
    `${ME}.`,
    `${ME}.qx`,
    `${ME}.QXX`,
    `${ME}.Q1`,
    `.QX`,
    `${ME}.all.QX`,
  ])("reads %j as All markets", (value) => {
    expect(readChoice(value, ME, MARKETS)).toBe(ALL_MARKETS);
  });

  it("never writes a value it couldn't read back", () => {
    expect(() => encodeChoice("not-a-uuid", "QX")).toThrow();
    expect(() => encodeChoice(ME, "qx")).toThrow();
    expect(() => encodeChoice(ME, "QX;path=/")).toThrow();
  });

  it.each([
    ["all", "all"],
    ["QX", "QX"],
    ["qx", null],
    ["QXY", null],
    ["", null],
    [null, null],
    [["QX"], null],
  ])("takes the submitted %j as %j", (value, expected) => {
    expect(parseSubmittedChoice(value)).toBe(expected);
  });
});

describe("the markets", () => {
  it("are the distinct codes, by name", async () => {
    const client = fakeClient({
      table: () => ({
        data: [{ market_code: "QY" }, { market_code: "QX" }, { market_code: "QY" }],
        error: null,
      }),
    });
    const markets = await readMarkets(client, capture().log);
    expect(markets?.map((m) => m.code)).toEqual(["QX", "QY"]);
  });

  it("say when a full answer may have been cut short by the API's row cap", async () => {
    const rows = Array.from({ length: MARKET_ROW_LIMIT }, (_, i) => ({
      market_code: i % 2 ? "QX" : "QY",
    }));
    const { log, lines } = capture();
    const markets = await readMarkets(
      fakeClient({ table: () => ({ data: rows, error: null }) }),
      log,
    );
    expect(markets?.map((m) => m.code)).toEqual(["QX", "QY"]);
    expect(lines).toEqual([
      { level: "error", event: "shell_markets_truncated", fields: { rows: MARKET_ROW_LIMIT } },
    ]);
  });

  it("are named by the code when the region has no name", () => {
    expect(marketName("QX")).toBe("QX");
  });

  it.each([
    ["an error", () => ({ data: null, error: { message: "boom" } }), "markets_lookup_failed"],
    ["an odd row", () => ({ data: [{ market_code: "qx" }], error: null }), "markets_shape"],
    ["a throw", () => new Error("timeout"), "Error"],
  ])("are null, and logged, on %s", async (_name, table, reason) => {
    const { log, lines } = capture();
    expect(await readMarkets(fakeClient({ table }), log)).toBeNull();
    expect(lines).toEqual([{ level: "error", event: "shell_markets_failed", fields: { reason } }]);
  });
});

describe("the sidebar's areas", () => {
  const ops: StaffMember = { userId: ME, role: "ops", name: "Fixture ops" };

  it("are the areas whose answer is the person's own role, in the table's order", async () => {
    const client = fakeClient({
      rpc: (area) => ({ data: area === "system" || area === "leads" ? "ops" : null, error: null }),
    });
    const { log, lines } = capture();
    const nav = await readableAreas(client, ops, log);
    expect(nav).toEqual({
      areas: STAFF_AREAS.filter((a) => a === "system" || a === "leads"),
      incomplete: false,
    });
    expect(lines).toEqual([]);
  });

  it("hide an area answered with another role", async () => {
    const client = fakeClient({ rpc: () => ({ data: "superadmin", error: null }) });
    expect((await readableAreas(client, ops, capture().log)).areas).toEqual([]);
  });

  it("hide what failed, say so, and log it", async () => {
    const client = fakeClient({
      rpc: (area) =>
        area === "leads"
          ? { data: null, error: { message: "boom" } }
          : area === "system"
            ? new Error("timeout")
            : area === "staff"
              ? { data: 42, error: null }
              : { data: "ops", error: null },
    });
    const { log, lines } = capture();
    const nav = await readableAreas(client, ops, log);
    expect(nav.incomplete).toBe(true);
    expect(nav.areas).not.toContain("leads");
    expect(nav.areas).not.toContain("system");
    expect(nav.areas).not.toContain("staff");
    expect(nav.areas).toHaveLength(STAFF_AREAS.length - 3);
    expect(lines).toEqual([
      expect.objectContaining({
        level: "error",
        event: "shell_nav_lookup_failed",
        fields: expect.objectContaining({ failed: 3 }),
      }),
    ]);
  });
});

describe("the display preferences", () => {
  it.each([
    ["light", "light"],
    ["dark", "dark"],
    ["blue", null],
    [undefined, null],
  ])("reads the theme %j as %j", (value, expected) => {
    expect(readTheme(value)).toBe(expected);
  });

  it("folds the sidebar only for 'collapsed'", () => {
    expect(readSidebarCollapsed("collapsed")).toBe(true);
    expect(readSidebarCollapsed("open")).toBe(false);
    expect(readSidebarCollapsed(undefined)).toBe(false);
  });

  it.each([
    ["production", "production"],
    ["preview", "preview"],
    ["development", "local"],
    [undefined, "local"],
  ])("names VERCEL_ENV=%j %j", (value, expected) => {
    expect(deploymentEnvironment({ VERCEL_ENV: value })).toBe(expected);
  });
});

describe("the avatar's initials", () => {
  it.each([
    ["Fixture ops", "FO"],
    ["fixture read only", "FR"],
    ["Single", "S"],
    ["  spaced   name ", "SN"],
    ["someone.else@staff.example.test", "S"],
    ["", "?"],
    ["   ", "?"],
  ])("are %j → %j", (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
