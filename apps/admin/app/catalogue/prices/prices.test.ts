// A car's prices and its Arabic name: the panel's lines, what the form takes, what may be sent, and the server
// action called directly (it is a POST anyone can send), against the contract fake with admin-mutate's own handler.
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { CarPrices as EngineCarPrices } from "../../../../../packages/engine-core/src/database.car-prices.types";
import { ROLE_ORDER, staffEmail } from "../../../e2e/fake-stack/fixtures.mjs";
import { mayAccess, readRoleMatrix } from "../../../e2e/fake-stack/role-matrix.mjs";
import { createFakeStack, type FakeStack } from "../../../e2e/fake-stack/server.mjs";
import * as session from "../../../e2e/fake-stack/session";
import { readCarPrices, type CarPrices } from "../read";
import { PriceRequest } from "./contract";
import { pricesCopy as copy, pricesFailure } from "./copy";
import { isArabic, readPrice, type PriceForm } from "./rules";
import { carPricesView } from "./view";

const next = vi.hoisted(() => ({ jar: new Map<string, string>(), flag: true }));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath, unstable_cache: (read: unknown) => read }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (next.jar.has(name) ? { name, value: next.jar.get(name) } : undefined),
    set: (name: string, value: string) => void next.jar.set(name, value),
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));
vi.mock("../../../lib/flags", async (original) => ({
  ...(await original<typeof import("../../../lib/flags")>()),
  isFlagEnabled: async (flag: string) => flag === "admin_car_prices" && next.flag,
}));
const { runPriceAction } = await import("./actions");

const [K9, VELA] = ["1", "2"].map((n) => `ca400000-0000-4000-8000-00000000000${n}`) as [
  string,
  string,
];
const S = "ca400000-0000-4000-8000-000000000011";
const TODAY = "2027-01-01";
const LINK = "https://dealer.example.test/s?y=2027";

const set = (more: Record<string, unknown> = {}) => ({
  action: "set_trim_price",
  input: {
    trim_id: S,
    market: "QX",
    expected_updated_at: null,
    amount: 1250000,
    on_request: false,
    is_official: false,
    source_url: LINK,
    seen_on: "2026-12-31",
    ...more,
  },
});
const ON_REQUEST = {
  amount: null,
  on_request: true,
  is_official: true,
  source_url: null,
  seen_on: null,
};

const row = {
  id: "h",
  market_code: "QX",
  on_request: false,
  source_url: null,
  seen_on: null,
  trim_id: "t",
};
const answer: CarPrices = {
  model_id: K9,
  publish_state: "published",
  name_en: "K 9",
  name_ar: "K 9",
  may_set_prices: true,
  may_set_name: true,
  markets: [
    { market_code: "QX", currency: "QXD", sold: true },
    { market_code: "QY", currency: "QYD", sold: true },
    { market_code: "QZ", currency: "QZD", sold: false },
  ],
  trims: [
    {
      id: "t",
      name_en: "S",
      prices: [
        {
          market_code: "QX",
          amount: 99000.5,
          on_request: false,
          is_official: false,
          source_url: "https://www.dealer.example.test/s",
          seen_on: "2026-12-30",
          updated_at: "2026-12-30T01:02:03.456789+00:00",
        },
      ],
    },
  ],
  history: [
    {
      ...row,
      amount: 99000.5,
      is_official: false,
      change: "update",
      at: "2026-12-30T10:00:00Z",
      by: "Ana",
    },
    {
      ...row,
      amount: 98000,
      is_official: true,
      change: "update",
      at: "2026-12-29T10:00:00Z",
      by: null,
    },
    {
      ...row,
      amount: 97000,
      is_official: null,
      change: "insert",
      at: "2026-12-28T10:00:00Z",
      by: null,
    },
    {
      ...row,
      market_code: "QY",
      amount: 5,
      is_official: true,
      change: "delete",
      at: "2026-12-28T10:00:00Z",
      by: "Ana",
    },
  ],
};

describe("the panel", () => {
  const view = carPricesView(answer, new Date("2026-12-31T22:30:00Z"));
  const lines = view.trims[0]?.lines ?? [];

  it("has each trim in each market the car is in, and the time of a price exactly as it was read", () => {
    expect(lines.map((l) => [l.market, l.price?.text ?? null, l.price?.official ?? null])).toEqual([
      ["QX", "QXD 99,000.50", false],
      ["QY", null, null],
      // QZ: not sold there, and no price left.
    ]);
    expect(lines[0]?.price).toMatchObject({
      at: "2026-12-30T01:02:03.456789+00:00",
      seen: "30 Dec 2026",
      source: { host: "dealer.example.test" },
    });
    // Cairo is already in the new year.
    expect(view).toMatchObject({ today: TODAY, published: true });
  });

  it("keeps the earlier prices, newest first, and never the one that is there as an earlier one", () => {
    expect(lines[0]?.past.map((p) => [p.text, p.official, p.again?.official])).toEqual([
      ["QXD 98,000", true, true],
      // From before it was recorded: nobody says whose it was.
      ["QXD 97,000", null, null],
    ]);
    expect(lines[1]?.past).toMatchObject([
      { text: copy.history.removed, again: null, set: expect.stringContaining("by Ana") },
    ]);
  });

  it("says there is no Arabic name while the English one stands in", () => {
    expect(view.name).toMatchObject({ arabic: null, kept: "K 9" });
    expect(carPricesView({ ...answer, name_ar: "كي 9" }, new Date()).name.arabic).toBe("كي 9");
  });
});

describe("the form", () => {
  const form: PriceForm = {
    onRequest: false,
    amount: "1,250,000",
    official: "yes",
    link: "",
    seen: TODAY,
  };
  const wrong = (more: Partial<PriceForm>) =>
    Object.keys(readPrice({ ...form, ...more }, TODAY).errors ?? {});

  it("reads what was typed", () => {
    expect(readPrice(form, TODAY).values).toEqual({
      on_request: false,
      amount: 1250000,
      is_official: true,
      source_url: null,
      seen_on: TODAY,
    });
    expect(readPrice({ ...form, onRequest: true, amount: "x" }, TODAY).values).toEqual(ON_REQUEST);
  });

  it("says what is wrong, and never guesses whose price it is", () => {
    for (const amount of ["", "0", "-5", "12,34", "1.005", "a lot"])
      expect(wrong({ amount })).toEqual(["amount"]);
    expect(wrong({ official: "" })).toEqual(["official"]);
    expect(wrong({ official: "no" })).toEqual(["link"]);
    for (const link of [
      "http://a.example.test",
      "a.example.test",
      "https://a@b.example.test",
      "https://10.0.0.1/",
    ])
      expect(wrong({ link }), link).toEqual(["link"]);
    expect(wrong({ official: "no", link: LINK })).toEqual([]);
    for (const seen of ["", "2027-01-02", "1999-12-31"]) expect(wrong({ seen })).toEqual(["seen"]);
  });

  it("wants Arabic letters in an Arabic name", () => {
    expect(["سيارة", "كي 9"].map(isArabic)).toEqual([true, true]);
    expect(["Car", "", "4", "س".repeat(121)].map(isArabic)).toEqual([false, false, false, false]);
  });
});

describe("the request", () => {
  it("has every key it needs, and nothing else", () => {
    const good = (r: unknown) => PriceRequest.safeParse(r).success;
    expect(good(set())).toBe(true);
    expect(good(set(ON_REQUEST))).toBe(true);
    for (const bad of [
      set({ source_url: null }), // not official, and it doesn't say where it was seen
      set({ seen_on: null }),
      set({ amount: null }),
      set({ amount: 0 }),
      set({ source_url: "javascript:alert(1)" }),
      set({ set_by: S }),
      set({ ...ON_REQUEST, is_official: false }),
      set({ market: "qx" }),
      set({ expected_updated_at: "yesterday" }),
      { action: "soft_delete", input: { entity: "model", id: K9 } },
      { action: "remove_trim_price", input: { trim_id: S, market: "QX" } },
      {
        action: "set_car_arabic_name",
        input: { model_id: K9, name_ar: "Car", expected_name_ar: "K 9" },
      },
    ])
      expect(good(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe("the action", () => {
  let stack: FakeStack;
  let url: string;
  let cookieName: string;
  const saved = { ...process.env };
  const log = vi.fn();
  const signedIn = async (email: string) => {
    next.jar = await session.signInWithTotp(url, email, cookieName);
  };
  const called = () => stack.state.log.some((r) => r.path === "/functions/v1/admin-mutate");
  const read = async (id = K9) => {
    const jar = await session.signInWithTotp(url, staffEmail("read_only"));
    const answer = await readCarPrices(session.sessionClient(url, jar), id, log);
    if (answer.kind !== "ok") throw new Error(answer.kind);
    return answer.data;
  };

  beforeAll(async () => {
    stack = createFakeStack();
    url = await stack.listen(0);
    cookieName = session.defaultCookieName(url);
    process.env.SUPABASE_URL = url;
    process.env.SUPABASE_ANON_KEY = session.ANON_KEY;
  });
  afterAll(async () => {
    process.env = saved;
    await stack.close();
  });
  beforeEach(async () => {
    await session.control(url, "reset");
    next.jar = new Map();
    next.flag = true;
    revalidatePath.mockClear();
    for (const stream of ["log", "warn", "error"] as const)
      vi.spyOn(console, stream).mockImplementation(() => {});
  });

  it("sets, changes and removes a price, and reads the page again each time", async () => {
    await signedIn(staffEmail("ops"));
    expect(await runPriceAction(set())).toEqual({ kind: "done" });
    const at = (await read()).trims[0]?.prices[0]?.updated_at;
    expect(await runPriceAction(set({ ...ON_REQUEST, expected_updated_at: at }))).toEqual({
      kind: "done",
    });
    // The same again: what this person saw isn't there any more.
    expect(await runPriceAction(set({ expected_updated_at: at }))).toEqual({
      kind: "refused",
      message: "Somebody else changed this first: look at it again.",
    });
    const now = (await read()).trims[0]?.prices[0]?.updated_at;
    expect(
      await runPriceAction({
        action: "remove_trim_price",
        input: { trim_id: S, market: "QX", expected_updated_at: now },
      }),
    ).toEqual({ kind: "done" });
    const after = await read();
    expect(after.trims[0]?.prices).toEqual([]);
    expect(after.history.map((h) => h.change)).toEqual(["delete", "update", "insert"]);
    expect(revalidatePath.mock.calls).toEqual(Array(4).fill(["/catalogue"]));
  });

  it("gives a car its Arabic name, and takes it off", async () => {
    await signedIn(staffEmail("artist"));
    const name = (name_ar: string | null, expected_name_ar: string) =>
      runPriceAction({
        action: "set_car_arabic_name",
        input: { model_id: VELA, name_ar, expected_name_ar },
      });
    expect(await name(" فيلا ثلاثة ", "فيلا 3")).toEqual({ kind: "done" });
    expect((await read(VELA)).name_ar).toBe("فيلا ثلاثة");
    expect(await name("أخرى", "فيلا 3")).toMatchObject({ kind: "refused" });
    expect(await name(null, "فيلا ثلاثة")).toEqual({ kind: "done" });
    expect((await read(VELA)).name_ar).toBe("Vela 3");
  });

  it.each(ROLE_ORDER)("%s: sets a price only as an owner or operations", async (role) => {
    await signedIn(staffEmail(role));
    expect(await runPriceAction(set())).toEqual(
      role === "superadmin" || role === "ops"
        ? { kind: "done" }
        : { kind: "refused", message: pricesFailure.notAllowed },
    );
    // An artist and tech change the catalogue, so they reach the database, which is what refuses them.
    expect(called()).toBe(mayAccess(readRoleMatrix(), role, "catalogue", "w"));
    expect((await read()).trims[0]?.prices).toHaveLength(
      role === "superadmin" || role === "ops" ? 1 : 0,
    );
  });

  it("sends nothing while switched off, or for a request that isn't one of its own", async () => {
    await signedIn(staffEmail("superadmin"));
    expect(await runPriceAction(set({ amount: -1 }))).toEqual({
      kind: "refused",
      message: pricesFailure.invalid,
    });
    next.flag = false;
    expect(await runPriceAction(set())).toEqual({
      kind: "refused",
      message: pricesFailure.pageOff,
    });
    expect(called()).toBe(false);
  });

  it("says when it isn't there yet, and when nobody knows whether it was saved", async () => {
    await signedIn(staffEmail("ops"));
    await session.control(url, "admin-mutate", { mode: "missing" });
    expect(await runPriceAction(set())).toEqual({
      kind: "refused",
      message: pricesFailure.notReady,
    });
    await session.control(url, "admin-mutate", { mode: "drop" });
    expect(await runPriceAction(set())).toEqual({
      kind: "unconfirmed",
      message: pricesFailure.unconfirmed,
    });
  });
});

it("the read has the database's shape", () => {
  // Branded: the engine's type is written with intersections, which are the same shape but not the same type.
  expectTypeOf<CarPrices>().branded.toEqualTypeOf<EngineCarPrices>();
});
