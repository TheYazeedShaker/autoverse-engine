import { describe, expect, it, vi } from "vitest";
import { answerSystem } from "../../e2e/fake-stack/system.mjs";
import type { CarMap } from "../../lib/cars/car-map";
import { checkRows, clientRows, namesFrom, questionLines, signInRows, wrongNow } from "./model";
import { readSystem, type DailyRow, type OpenRow, type SignInsAnswer } from "./read";
import { parseTab, placeHref } from "./query";
import { when } from "./words";

const NOW = new Date("2026-12-30T12:00:00Z");
const side = (brandKey: string, market: string, id = "id-2") => ({
  id,
  brandKey,
  modelKey: "car-2",
  markets: [market],
  brandName: brandKey,
  modelName: "Old Vela",
  brand: { slug: "lumora", name: "Lumora" },
});
const map: CarMap = {
  state: "ok",
  opens: true,
  cars: [{ id: "id-2", name: "Vela 3", brand: { slug: "lumora", name: "Lumora" } }],
  sides: [side("lumora", "QX"), side("lumora-qy", "QY")],
};
const names = namesFrom(map);
const open = (
  kind: OpenRow["kind"],
  brand_id: string | null,
  model_id: string | null,
): OpenRow => ({
  id: 1,
  at: "2026-12-29T08:00:00Z",
  kind,
  brand_id,
  model_id,
});
const down = { brand_id: "lumora-qy", model_id: "car-2", since: "2026-12-30T11:55:00Z" };

describe("what is wrong now", () => {
  it("says a car that is down once, since the problem began, and the server before what is unusual", () => {
    const lines = wrongNow(
      [down],
      [
        open("silent", "lumora", "car-2"),
        open("pictures", "lumora-qy", "car-2"),
        open("problems", null, null),
      ],
      names,
      NOW,
    );
    expect(lines.map((l) => [l.label, l.note, l.place])).toEqual([
      ["Lumora Vela 3, QY isn't working", "since 29 Dec, 10:00", "checks"],
      ["The configurator server is failing or slow", "since 29 Dec, 10:00", "speed"],
      ["Lumora Vela 3, QX has gone quiet", "since 29 Dec, 10:00", "checks"],
    ]);
  });

  it("knows only the newest check when nothing says when it began, and names an unknown car by its ids", () => {
    const [line] = wrongNow([{ ...down, brand_id: "abc", model_id: "atto-08" }], [], names, NOW);
    expect(line).toMatchObject({
      label: "ABC Atto 08 isn't working",
      note: "its newest check failed, today 13:55",
      place: "checks",
    });
  });
});

describe("the checks", () => {
  const daily: DailyRow[] = [
    {
      brand_id: "lumora",
      model_id: "car-2",
      days: [
        { day: "2026-12-28", checks: 3000, ok: 3000 },
        { day: "2026-12-30", checks: 3000, ok: 2999 },
      ],
    },
  ];
  const rows = (failing: Parameters<typeof checkRows>[1]) =>
    checkRows(daily, failing, names, "2026-12-30", 3);

  it("have a bar a day, a gap where nothing was checked, and never round up to 100%", () => {
    expect(rows([])[0]).toMatchObject({
      name: "Vela 3",
      under: "Lumora · QX",
      state: "working",
      days: ["good", "none", "bad"],
      failed: 1,
      passed: 99.9,
    });
  });

  it("list a configurator nobody checked, and put what is down first", () => {
    expect(rows([]).map((r) => r.state)).toEqual(["working", "unchecked"]);
    expect(rows([down]).map((r) => [r.key, r.state])).toEqual([
      ["lumora-qy/car-2", "failing"],
      ["lumora/car-2", "working"],
    ]);
    expect(rows(null).map((r) => r.state)).toEqual([null, null]);
  });
});

it("puts every car with a failed check before one without, and one down before both", () => {
  const car = (model_id: string, ok: number) => ({
    brand_id: "b",
    model_id,
    days: [{ day: "2026-12-30", checks: 10_000, ok }],
  });
  const rows = checkRows(
    [car("a-fine", 10_000), car("one-miss", 9_999), car("many", 5_000), car("down", 9_998)],
    [{ brand_id: "b", model_id: "down", since: "2026-12-30T11:55:00Z" }],
    namesFrom({ state: "failed" }),
    "2026-12-30",
    14,
  );
  expect(rows.map((r) => r.key)).toEqual(["b/down", "b/many", "b/one-miss", "b/a-fine"]);
});

it("each line leads to its tab, and the tab in the address is one of the three", () => {
  expect(placeHref("checks")).toBe("/system#checks");
  expect(placeHref("sign-ins")).toBe("/system?tab=n-gen#sign-ins");
  expect(parseTab({ tab: "alerts" })).toBe("alerts");
  expect([parseTab({}), parseTab({ tab: ["alerts"] }), parseTab({ tab: "x" })]).toEqual(
    Array(3).fill("configurators"),
  );
});

describe("N-Gen's sign-ins", () => {
  const ask = (emails: boolean, names: boolean) =>
    answerSystem("normal", "admin_ngen_sign_ins", { p_days: 7 }, { emails, names })
      .body as SignInsAnswer;

  it("say who, for a role that may know", () => {
    const answer = ask(true, true);
    expect(questionLines(answer, new Date())[0]).toMatchObject({
      label: "driver@client-one.example.test signed in from Paris, France",
      note: expect.stringMatching(
        /^Fixture Motors · expected from United Arab Emirates, Egypt · 2 times, last /,
      ) as unknown,
    });
    const [first] = signInRows(answer, true, new Date());
    expect(first).toMatchObject({ status: "asks", client: "Fixture Motors" });
    expect(first?.clientHref).toMatch(/^\/clients\?client=/);
    expect(signInRows(answer, false, new Date())[0]?.clientHref).toBeNull();
    expect(clientRows(answer, true)).toHaveLength(2);
  });

  it("have no address, city or client for a role that may not", () => {
    const answer = ask(false, false);
    const said = JSON.stringify([
      questionLines(answer, new Date()),
      signInRows(answer, true, new Date()),
      clientRows(answer, true),
    ]);
    expect(said).not.toMatch(/@|Paris|Dubai|Fixture Motors|clients\?/);
    expect(said).toContain("Somebody with an account signed in from France");
    expect(said).toContain("Nmesis staff");
  });
});

describe("the reads", () => {
  const client = (answer: (name: string) => unknown) =>
    ({
      rpc: (name: string) => {
        const done = { retry: () => done, abortSignal: () => Promise.resolve(answer(name)) };
        return done;
      },
    }) as never;

  it("tell a failed read, a missing function and N-Gen not being here apart", async () => {
    const log = vi.fn();
    const read = await readSystem(
      client((name) => {
        if (name === "admin_ngen_sign_ins") return { data: null, error: null };
        if (name === "admin_ops_uptime_daily") return { data: null, error: { code: "PGRST202" } };
        return { data: null, error: { code: "57014", message: "ops@studio.example.test" } };
      }),
      log,
    );
    expect(read.nGen).toEqual({ data: null });
    expect(read.daily).toBe("missing");
    expect([read.failing, read.open, read.alerts, read.emails]).toEqual([null, null, null, null]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("@");
  });

  it("read the fake's answers", async () => {
    const read = await readSystem(
      client((name) => ({
        data:
          name.startsWith("admin_ops_alerts") || name.endsWith("streaks")
            ? []
            : answerSystem("normal", name, { p_days: 14 }, { emails: false, names: false }).body,
        error: null,
      })),
      vi.fn(),
    );
    expect(Object.values(read).every((r) => r !== null && r !== "missing")).toBe(true);
  });
});

it("a time is today's clock, or the day and the clock, in Cairo", () => {
  expect(when("2026-12-30T09:05:00Z", NOW)).toBe("today 11:05");
  expect(when("2026-12-29T23:30:00Z", NOW)).toBe("today 01:30");
  expect(when("2026-12-29T12:30:00Z", NOW)).toBe("29 Dec, 14:30");
});
