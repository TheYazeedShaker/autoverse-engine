// @vitest-environment node
// The changes to a client's contract, charges, exceptions and top-ups: server actions anyone can send a POST to,
// against the contract fake with admin-mutate's own handler behind it; and what a change does, in words.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHARGE_QUANTITY_MAX,
  CONTRACT_LENGTHS,
  TOPUP_TOKENS_MAX,
} from "../../../../packages/engine-core/src/database.contracts-edit.types";
import { CLIENT_IDS } from "../../e2e/fake-stack/clients.mjs";
import { ROLE_ORDER, staffEmail } from "../../e2e/fake-stack/fixtures.mjs";
import { createFakeStack, type FakeStack } from "../../e2e/fake-stack/server.mjs";
import * as session from "../../e2e/fake-stack/session";
import { changeLine } from "../../lib/overview/words";
import type { Change } from "../../lib/overview/sections";
import { contractCopy, contractFailure as words } from "./contract-copy";
import { effectWords, type Effect, type Use } from "./contract-effect";

import type { ContractRequest } from "./contract-request";
import { addMonths, readNumber, SIZES } from "./contract-rules";
import { cycleLead, paidLeft, type Topup } from "./contract-view";

const next = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  flags: new Set<string>(),
  revalidated: 0,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: () => void next.revalidated++,
  unstable_cache: (f: unknown) => f,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...next.jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (next.jar.has(name) ? { name, value: next.jar.get(name) } : undefined),
    set: (name: string, value: string) => void next.jar.set(name, value),
    delete: (name: string) => void next.jar.delete(name),
  }),
  headers: async () => new Headers({ host: "admin.example.test" }),
}));
vi.mock("../../lib/flags", async (original) => ({
  ...(await original<typeof import("../../lib/flags")>()),
  isFlagEnabled: async (flag: string) => next.flags.has(flag),
}));
const { changeContract } = await import("./contract-actions");
const { requestContractToEdit } = await import("./contract-read");

let stack: FakeStack;
let url: string;
let logged: string[] = [];
const saved = { ...process.env };
beforeAll(async () => {
  stack = createFakeStack();
  url = await stack.listen(0);
  Object.assign(process.env, { SUPABASE_URL: url, SUPABASE_ANON_KEY: "sb_publishable_fixture" });
});
afterAll(async () => {
  process.env = saved;
  await stack.close();
});
beforeEach(async () => {
  await session.control(url, "reset");
  next.jar = new Map();
  next.revalidated = 0;
  next.flags = new Set(["admin_clients", "admin_contracts_edit"]);
  logged = [];
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation((...l: unknown[]) => void logged.push(l.join(" ")));
});
const signIn = async (role: string) => {
  next.jar = await session.signInWithTotp(url, staffEmail(role));
};
const read = async (role: string, id = CLIENT_IDS.yearly) => {
  const got = await requestContractToEdit({ role } as never, id);
  if (got?.kind !== "ok") throw new Error(`the read: ${JSON.stringify(got)}`);
  return got.data;
};
const refused = (message: string) => ({ kind: "refused", message });
const sent = () =>
  stack.state.log.filter((r) => r.path.endsWith("/admin-mutate") && r.method === "POST").length;

type Body = { action: ContractRequest["action"]; input: Record<string, unknown> };
/** One good change of each kind, but for its state. Charge 1 has an amount; 3 is on an invoice. */
const changes: Body[] = [
  { action: "save_contract", input: { changes: { plan_id: "starter" } } },
  { action: "end_contract", input: { typed_name: "Fixture Motors" } },
  { action: "save_charge", input: { id: null, changes: { kind: "addon", label: "SECRET" } } },
  {
    action: "save_exception",
    input: { key: "studio.seats", value: 12, reason: "SECRET", expires_on: null },
  },
  { action: "end_exception", input: { key: "studio.seats" } },
  {
    action: "add_topup",
    input: { tokens: 10_000, price: 432.1, bought_on: null, expires_on: null, note: "SECRET" },
  },
  { action: "correct_topup", input: { id: 1, tokens: 8123, price: 777.77, reason: "SECRET" } },
];
const PRICE = ["save_exception", "end_exception", "add_topup", "correct_topup"];
const input = (c: Body, state: string, more: object = {}) => ({
  action: c.action,
  input: {
    organisation_id: CLIENT_IDS.yearly,
    expected_state: state,
    ...c.input,
    ...(c.action === "save_charge" ? {} : { preview: true, confirmed: null, ...more }),
  },
});

describe("the changes to a contract", () => {
  it("each is looked at first, then saved with that yes, by who may and nobody else", async () => {
    for (const role of ROLE_ORDER) {
      await session.control(url, "reset");
      await signIn(role);
      for (const c of changes) {
        await session.control(url, "clients", { fresh: true });
        const may = PRICE.includes(c.action)
          ? ["superadmin", "finance"].includes(role)
          : ["superadmin", "ops", "sales"].includes(role);
        const name = `${role} ${c.action}`;
        if (!may) {
          expect(await changeContract(input(c, "0".repeat(32))), name).toEqual(
            refused(words.notAllowed),
          );
          continue;
        }
        const { state } = await read(role);
        const look = await changeContract(input(c, state));
        expect(look.kind, `${name} ${JSON.stringify(look)}`).toBe("done");
        if (c.action === "save_charge") continue;
        expect(look.preview?.changed, name).toBe(true);
        expect((await read(role)).state, `${name}: a look saves nothing`).toBe(state);
        const confirmed = look.preview!.effect.confirm;
        expect(confirmed, name).not.toBeNull();
        expect(
          await changeContract(input(c, state, { preview: false })),
          `${name} without its yes`,
        ).toMatchObject({ kind: "refused", message: expect.stringContaining("said yes to") });
        expect(await changeContract(input(c, state, { preview: false, confirmed })), name).toEqual({
          kind: "done",
        });
        expect((await read(role)).state, name).not.toBe(state);
      }
    }
  }, 60_000);

  it("a look doesn't load the page again; a save and a refusal do", async () => {
    await signIn("superadmin");
    const { state } = await read("superadmin");
    const look = await changeContract(input(changes[0]!, state));
    expect(next.revalidated).toBe(0);
    await session.control(url, "clients", { touchContract: CLIENT_IDS.yearly });
    const late = input(changes[0]!, state, {
      preview: false,
      confirmed: look.preview!.effect.confirm,
    });
    expect(await changeContract(late)).toMatchObject({
      message: expect.stringContaining("Somebody else changed this client's contract"),
    });
    expect(next.revalidated).toBe(1);
  });

  it("an amount is the owner's alone", async () => {
    for (const role of ["ops", "sales"]) {
      await signIn(role);
      const { state, may, charges, topups, contract } = await read(role);
      expect(may).toEqual({ contract: true, amount: false, exceptions: false, topups: false });
      expect([contract?.price, contract?.notes, topups]).toEqual([null, null, null]);
      expect(charges.map((c) => [c.unit_price, c.priced])).toEqual([
        [null, true],
        [null, true],
        [null, true],
      ]);
      for (const c of [
        { action: "save_contract", input: { changes: { price: 1 } } },
        { action: "save_charge", input: { id: null, changes: { kind: "addon", unit_price: 1 } } },
      ] as Body[])
        expect(await changeContract(input(c, state))).toEqual(refused(words.notAllowed));
      expect(
        await changeContract({
          action: "remove_charge",
          input: { organisation_id: CLIENT_IDS.yearly, expected_state: state, id: 1 },
        }),
      ).toMatchObject({ message: expect.stringContaining("only the owner") });
    }
  });

  it("nothing is sent with the page or its forms off, or for a bad request", async () => {
    await signIn("superadmin");
    const { state } = await read("superadmin");
    for (const flag of ["admin_clients", "admin_contracts_edit"]) {
      next.flags.delete(flag);
      expect(await changeContract(input(changes[0]!, state))).toEqual(refused(words.pageOff));
      next.flags.add(flag);
    }
    const [contract, , , exception, , topup] = changes as [Body, Body, Body, Body, Body, Body];
    for (const bad of [
      null,
      { action: "delete_topup", input: {} },
      input({ ...contract, input: { changes: { status: "ended" } } }, state),
      input({ ...contract, input: { changes: { currency: "EGP" } } }, state),
      input(contract, "nothing"),
      { ...input(contract, state), input: { ...input(contract, state).input, preview: undefined } },
      input({ ...topup, input: { ...topup.input, tokens: -5 } }, state),
      input({ ...topup, input: { ...topup.input, expires_on: undefined } }, state),
      input({ ...exception, input: { ...exception.input, reason: " " } }, state),
    ])
      expect(await changeContract(bad), JSON.stringify(bad)).toEqual(refused(words.invalid));
    expect(sent()).toBe(0);
    next.flags.delete("admin_contracts_edit");
    expect(await requestContractToEdit({ role: "superadmin" } as never, CLIENT_IDS.yearly)).toBe(
      null,
    );
  });

  it("a look whose answer never came changed nothing, and says so; a save may have", async () => {
    await signIn("superadmin");
    const { state } = await read("superadmin");
    await session.control(url, "clients", { contractMode: "down" });
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (to: string | URL | Request, init?: RequestInit) =>
      String(to).endsWith("/functions/v1/admin-mutate")
        ? Promise.reject(new Error("lost"))
        : real(to, init),
    );
    expect(await changeContract(input(changes[0]!, state))).toEqual(refused(words.noAnswer));
    expect(await changeContract(input(changes[0]!, state, { preview: false }))).toEqual({
      kind: "unconfirmed",
      message: words.unconfirmed,
    });
    vi.unstubAllGlobals();
    await session.control(url, "admin-mutate", { mode: "missing" });
    expect(await changeContract(input(changes[0]!, state))).toEqual(refused(words.notReady));
  });

  it("no amount, name or note is ever logged", async () => {
    await signIn("superadmin");
    for (const c of changes) {
      await session.control(url, "clients", { fresh: true });
      const { state } = await read("superadmin");
      const look = await changeContract(input(c, state));
      await changeContract(
        input(c, state, { preview: false, confirmed: look.preview?.effect.confirm }),
      );
    }
    const lines = logged.join("\n") + JSON.stringify(stack.state.functionLog);
    expect(lines).toContain("correct_topup");
    expect(lines).not.toMatch(/SECRET|Fixture Motors|432\.1|777\.77/);
  });
});

describe("what a change does, in words", () => {
  const use = (over: Partial<Use> = {}, tokens: Use["tokens"] = {}): Use => ({
    status: "active",
    managed: true,
    trial_ended: false,
    bills: true,
    next_invoice_on: "2027-01-20",
    configurators_pause_on: null,
    ...over,
    tokens: {
      monthly: 1000,
      total: 900,
      period_from: "2026-12-20",
      period_to: "2027-01-19",
      ...tokens,
    },
  });
  const names = [
    { key: "studio.seats", label: "Seats", kind: "number" },
    { key: "studio.credits_monthly", label: "Credits a month", kind: "number" },
  ];
  const say = (before: Use, after: Use, features: Effect["features"] = [], confirm = "x") =>
    effectWords({ confirm, features, before, after }, names);
  const words_ = contractCopy.effect;

  it("nothing, when the client notices nothing", () => {
    expect(effectWords({ confirm: null, features: [], before: use(), after: use() }, [])).toEqual({
      lines: [],
      notes: [words_.nothing],
    });
  });

  it("each thing that differs, once, before and after; tokens never twice", () => {
    const { lines, notes } = say(use(), use({}, { monthly: 5000, total: 4900 }), [
      { key: "studio.credits_monthly", before: 1000, after: 5000 },
      { key: "studio.seats", before: 3, after: null },
      { key: "studio.unknown", before: false, after: true },
    ]);
    expect(lines).toEqual([
      { what: "Tokens it is given", before: "1,000 a month", after: "5,000 a month" },
      { what: "Tokens left now", before: "900", after: "4,900" },
      { what: "Seats", before: "3", after: "No limit" },
      { what: "studio.unknown", before: "No", after: "Yes" },
    ]);
    expect(notes).toEqual([words_.soon]);
  });

  it("another last day: another number of tokens for the whole contract, and the pause", () => {
    const { lines } = say(
      use({}, { term: true, allowance: 12_000, total: 12_000, period_to: "2027-12-19" }),
      use(
        { configurators_pause_on: "2027-06-20" },
        { term: true, allowance: 6000, total: 6000, period_to: "2027-06-19" },
      ),
    );
    expect(lines.map((l) => [l.what, l.after])).toEqual([
      ["Tokens it is given", "6,000 for the whole contract"],
      ["Tokens left now", "6,000"],
      ["Counted", "20 Dec 2026 to 19 Jun 2027"],
      ["Its configurators", "Go off on 20 Jun 2027"],
    ]);
  });

  it("a trial set running is billed from then on", () => {
    const { lines, notes } = say(
      use(
        { status: "trial", bills: false, next_invoice_on: null },
        { period_to: null, monthly: 1000 },
      ),
      use({}, { monthly: 5000 }),
    );
    expect(lines[0]).toEqual({ what: "Contract", before: "On trial", after: "Running" });
    expect(lines[1]).toMatchObject({ before: "1,000 for the trial", after: "5,000 a month" });
    expect(lines.at(-1)).toMatchObject({ before: "None", after: "20 Jan 2027" });
    expect(notes).toContain(words_.billingStarts);
  });

  it("a pause stops the billing, not the client", () => {
    const { notes } = say(use(), use({ status: "paused", bills: false, next_invoice_on: null }));
    expect(notes[0]).toContain("its people can still use N-Gen");
  });

  it("an end closes N-Gen, says the pause that still comes, and lists no feature", () => {
    const { lines, notes } = say(
      use({ configurators_pause_on: "2027-02-01" }),
      use(
        {
          status: "ended",
          bills: false,
          next_invoice_on: null,
          configurators_pause_on: "2027-02-01",
        },
        { monthly: 0, total: 0, period_from: null, period_to: null },
      ),
      [{ key: "studio.seats", before: 3, after: 0 }],
    );
    expect(lines.map((l) => l.what)).toEqual([
      "Contract",
      "Tokens it is given",
      "Tokens left now",
      "Next invoice drafted",
    ]);
    expect(notes.slice(0, 2)).toEqual([words_.closes, words_.stillPauses("1 Feb 2027")]);
  });

  it("a first contract opens N-Gen with what the plan includes", () => {
    const none = use(
      { status: null, managed: false, bills: false, next_invoice_on: null },
      { monthly: 0, total: 0, period_from: null, period_to: null },
    );
    const { lines, notes } = say(none, use(), [{ key: "studio.seats", before: null, after: 3 }]);
    expect(lines[0]).toEqual({ what: "Contract", before: "No contract", after: "Running" });
    expect(lines.some((l) => l.what === "Seats")).toBe(false);
    expect(notes[0]).toBe(words_.opens);
  });
});

describe("the small rules", () => {
  it("are the database's", () => {
    expect(SIZES).toEqual({
      notes: CONTRACT_LENGTHS.notes,
      charge: CONTRACT_LENGTHS.charge,
      quantity: CHARGE_QUANTITY_MAX,
      reason: CONTRACT_LENGTHS.exception_reason,
      correction: CONTRACT_LENGTHS.topup_reason,
      tokens: TOPUP_TOKENS_MAX,
    });
    expect(CONTRACT_LENGTHS.topup_note).toBe(SIZES.reason);
  });

  it("read a number, count months, and what is left of a price", () => {
    expect(["1,250.50", "0", "", "-1", "1.005", "1e3"].map((t) => readNumber(t, 2))).toEqual([
      1250.5,
      0,
      null,
      null,
      null,
      null,
    ]);
    expect(readNumber("12.5", 0)).toBeNull();
    // A comma for the decimals isn't a comma for the thousands.
    for (const t of ["99,50", "1,5", "1,2345", "12,34,567", ",100"])
      expect(readNumber(t, 2), t).toBeNull();
    expect(readNumber("1,234,567", 0)).toBe(1234567);
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    const t = (id: number, price: number | null, corrects: number | null = null) =>
      ({ id, price, corrects }) as Topup;
    const all = [t(1, 777.77), t(2, -300.07, 1), t(3, -100, 1), t(4, 50)];
    expect(all.map((x) => paidLeft(x, all))).toEqual([377.7, -300.07, -100, 50]);
  });

  it("another cycle says that the agreed number stays, and to whoever can't see it too", () => {
    const was = { price: 1000, currency: "USD" as const };
    expect(cycleLead("yearly", was, true)).toMatch(/1,000.* a year/);
    expect(cycleLead("yearly", { ...was, price: null }, false)).toContain("now a year");
    expect(cycleLead("yearly", { ...was, price: null }, true)).toBeUndefined();
    expect(cycleLead(undefined, was, true)).toBeUndefined();
    expect(cycleLead("yearly", null, true)).toBeUndefined();
  });

  it("the history has a sentence for each, and names the client", () => {
    for (const action of [
      ...["added", "changed", "ended"].map((a) => `contract.${a}`),
      ...["added", "changed", "removed"].map((a) => `charge.${a}`),
      ...["added", "changed", "ended"].map((a) => `exception.${a}`),
      ...["topup.added", "topup.corrected"],
    ])
      expect(
        changeLine({ area: "clients", action, target: "C", actor_name: "P" } as Change),
        action,
      ).toEqual({ who: "P", what: expect.stringContaining("client"), where: "C" });
  });
});
