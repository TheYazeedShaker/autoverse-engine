import { describe, expect, it, vi } from "vitest";
import { adminClients } from "../../e2e/fake-stack/clients.mjs";
import { answerFinance } from "../../e2e/fake-stack/finance.mjs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateIn } from "../../lib/overview/figures";
import { ClientRows } from "../clients/read";
import {
  contractLines,
  costMonths,
  costsByCategory,
  hostingAndAi,
  invoiceLine,
  lastMonths,
  recurring,
  revenueBars,
  revenueByKind,
  todoLines,
  tokenFigures,
  tokenLines,
  totalOf,
  type Where,
} from "./model";
import { figureWords, sumOf, sumWords } from "./money";
import { parseFinanceQuery } from "./query";
import {
  readCosts,
  readExceptions,
  readInvoice,
  readInvoices,
  readInvoiceTotals,
  readRevenue,
  readTokens,
} from "./read";

/** Amounts keep "EGP 300" on one line with a space that never breaks. */
const spaced = (text: string | null | undefined) => text?.replaceAll("\u00a0", " ");
const TODAY = dateIn("Africa/Cairo", new Date());
const MONTHS = lastMonths(TODAY, 12);
const PERIOD = { p_from: MONTHS[11] ?? TODAY, p_to: TODAY };
const WHERE = { origin: "https://admin.example.test", editor: true, clients: true };

type Mode = Parameters<typeof answerFinance>[0];
/** The fake's answers through the page's own readers. */
function database(mode: Mode = "normal") {
  const calls: { name: string; args: unknown }[] = [];
  const rpc = (name: string, args: Record<string, number>) => {
    calls.push({ name, args });
    const { status, body } = answerFinance(mode, name, args, true);
    const answer = status === 200 ? { data: body, error: null } : { data: null, error: body };
    return { retry: () => ({ abortSignal: () => Promise.resolve(answer) }) };
  };
  return { supabase: { rpc } as unknown as SupabaseClient, calls };
}
const log = vi.fn();
async function ok<T>(read: Promise<{ kind: string; data?: T }>): Promise<T> {
  const r = await read;
  if (r.kind !== "ok" || r.data === undefined) throw new Error(r.kind);
  return r.data;
}
const clients = ClientRows.parse(adminClients("finance"));
const { supabase } = database();
const invoices = (await ok(readInvoices(supabase, log))).rows;

describe("money", () => {
  it("is added in whole cents and never across currencies", () => {
    const tenth = sumOf(Array.from({ length: 3 }), () => [["USD", 0.1]]);
    expect(tenth.USD).toBe(0.3);
    expect(spaced(sumWords({ USD: 10.5, EGP: 777 }))).toBe("$10.50 + EGP 777");
    expect(spaced(sumWords({ USD: 0, EGP: 777.7 }))).toBe("EGP 777.70");
    expect(sumWords({ USD: 0, EGP: 0 })).toBe("$0");
    expect(spaced(figureWords({ USD: 1154.7, EGP: 1155.4 }))).toBe("$1,155\nEGP 1,155");
  });
});

describe("the invoices", () => {
  const line = (n: number, where: Where = WHERE) => {
    const row = invoices.find((r) => r.number.endsWith(String(n)));
    if (!row) throw new Error("no such invoice");
    return invoiceLine(row, TODAY, where);
  };

  it("are late from the day after they were due, marked or not", () => {
    expect(line(6)).toMatchObject({
      state: "overdue",
      daysLate: 3,
      filters: ["todo", "overdue", "unpaid"],
    });
    expect(line(7)).toMatchObject({ state: "sent", daysLate: 0, filters: ["unpaid"] });
    expect(line(4)).toMatchObject({
      state: "partly_paid",
      daysLate: 56,
      owed: "EGP\u00a0577.70 still owed",
    });
  });

  it("owe nothing when they are a draft, paid or void", () => {
    for (const n of [9, 3, 2]) expect(line(n)).toMatchObject({ owed: null });
  });

  it("open their own page here once they are changed here", () => {
    const here = { ...WHERE, here: true };
    expect(line(9, here).action).toEqual({
      label: "Check and send",
      href: line(9).href,
      here: true,
    });
    expect(line(7, { ...here, editor: false }).action).toBe(null);
  });
  it("open the current admin, and offer a change only to someone who may make it", () => {
    expect(line(9).action?.label).toBe("Check and send ↗");
    expect(line(7).action).toEqual({
      label: "Record a payment ↗",
      href: "https://admin.example.test/admin/finance#invoices",
      here: false,
    });
    expect(line(3).action).toBeNull();
    expect(line(9, { ...WHERE, editor: false }).action).toBeNull();
    expect(line(9, { origin: null, editor: true, clients: false })).toMatchObject({
      href: "/finance?invoice=47000000-0000-4000-8000-000000000009",
      print: null,
      clientHref: null,
      action: null,
    });
  });

  it("are read a page after another, up to a limit", async () => {
    const page = Array.from({ length: 200 }, () => ({ ...invoices[0], total_count: 1300 }));
    const offsets: number[] = [];
    const many = {
      rpc: (_: string, { p_offset }: { p_offset: number }) => {
        offsets.push(p_offset);
        const answer = Promise.resolve({ data: page, error: null });
        return { retry: () => ({ abortSignal: () => answer }) };
      },
    } as unknown as SupabaseClient;
    const read = await ok(readInvoices(many, log));
    expect([read.rows.length, read.all, offsets]).toEqual([1000, 1300, [0, 200, 400, 600, 800]]);
  });
});

describe("what needs doing", () => {
  it("is the late invoices first, and each count is its list's", async () => {
    const exceptions = await ok(readExceptions(supabase, 60, log));
    const lines = todoLines({ today: TODAY, invoices, clients, exceptions });
    expect(lines.map((l) => [l.key, l.count, l.href])).toEqual([
      ["overdue", 3, "/finance?invoices=overdue#invoices"],
      ["draft", 2, "/finance?invoices=draft#invoices"],
      ["trials", 1, "/finance?contracts=trials-ending#contracts"],
      ["ending", 1, "/finance?contracts=ending#contracts"],
      ["exceptions", 2, "/finance?exceptions=soon#exceptions"],
      ["waiting", 1, "/finance?invoices=unpaid#invoices"],
    ]);
    expect(spaced(lines[0]?.detail)).toBe(
      "$377.70 + EGP 1,155.40. Longest: Late Cars, 56 days late",
    );
    const contracts = contractLines(clients, TODAY, WHERE);
    for (const f of ["trials-ending", "ending"] as const)
      expect(contracts.filter((c) => c.filters.includes(f))).toHaveLength(1);
  });

  it("has no line for what couldn't be read", () => {
    expect(todoLines({ today: TODAY, invoices: null, clients: null, exceptions: null })).toEqual(
      [],
    );
  });
});

describe("the figures", () => {
  it("count what running and late contracts are worth, trials and others not", () => {
    expect(recurring(clients)).toEqual({ sum: { USD: 950.84, EGP: 577.7 }, contracts: 2 });
  });

  it("agree with each other: what is owed is the invoices' own sum", async () => {
    const totals = await ok(readInvoiceTotals(supabase, PERIOD, log));
    const unpaid = invoices.filter((r) => ["sent", "partly_paid", "overdue"].includes(r.status));
    expect(totalOf(totals, "outstanding")).toEqual(
      sumOf(unpaid, (r) => [[r.currency, r.outstanding]]),
    );
    const late = unpaid.filter((r) => r.due_date && r.due_date < TODAY);
    expect(totalOf(totals, "overdue")).toEqual(sumOf(late, (r) => [[r.currency, r.outstanding]]));
  });

  it("draw each currency on its own scale, from its first month with something", async () => {
    const revenue = await ok(readRevenue(supabase, PERIOD, log));
    const sets = revenueBars(revenue, MONTHS);
    expect(
      sets.map((s) => [s.currency, s.rows.length, Math.max(...s.rows.map((r) => r.bar))]),
    ).toEqual([
      ["USD", 6, 100],
      ["EGP", 3, 100],
    ]);
    expect(sets[0]?.rows[4]).toMatchObject({ figure: "–", bar: 0 });
    expect(revenueByKind(revenue)).toContainEqual({
      kind: "plan",
      words: "$10,831.70 + EGP\u00a01,155.40",
    });
    expect(revenueBars([], MONTHS)).toEqual([]);
  });

  it("put hosting and AI apart from the rest, and say nothing for a month with nothing", async () => {
    const costs = await ok(readCosts(supabase, PERIOD, log));
    expect(hostingAndAi(costs, MONTHS[0] ?? "")).toEqual({ USD: 129.34, EGP: 0 });
    expect(hostingAndAi(costs, MONTHS[9] ?? "")).toBeNull();
    expect(costMonths(costs, MONTHS).map((m) => [sumWords(m.hosting), sumWords(m.other)])).toEqual([
      ["$105.40", "EGP\u00a07,770"],
      ["$115.40", "$377"],
      ["$97.70", "$0"],
    ]);
    expect(costsByCategory(costs, MONTHS[0] ?? "")).toContainEqual({
      category: "railway",
      words: "$27.70",
      typed: true,
    });
  });

  it("name each client's tokens, the most used first", async () => {
    const tokens = await ok(readTokens(supabase, PERIOD, log));
    expect(tokenFigures(tokens)).toEqual({
      sold: 8600,
      used: 1624.5,
      expired: 100,
      soldFor: "$777.77 + EGP\u00a0777",
      cost: "$16.17",
    });
    expect(tokenLines(tokens, clients, WHERE).map((l) => [l.client, l.used])).toEqual([
      ["Fixture Motors", 1240.5],
      ["Open Trial Cars", 384],
    ]);
    expect(tokenLines(tokens, null, WHERE)[0]).toMatchObject({ client: "A client", href: null });
  });
});

it("a database without the exceptions read is missing, never none", async () => {
  expect(await readExceptions(database("no-exceptions").supabase, 60, log)).toEqual({
    kind: "missing",
  });
});

it("the logs carry no client and no amount", async () => {
  const quiet = vi.fn();
  await readInvoices(database("down").supabase, quiet);
  expect(quiet).toHaveBeenCalledOnce();
  expect(JSON.stringify(quiet.mock.calls)).not.toMatch(/777|Fixture|46000000/);
});

it("the address keeps only what the page knows", () => {
  expect(parseFinanceQuery({ invoices: "overdue", contracts: "x" })).toEqual({
    invoices: "overdue",
    contracts: "",
    exceptions: false,
    invoice: null,
    change: false,
  });
  const id = "47000000-0000-4000-8000-000000000004";
  expect(parseFinanceQuery({ invoice: id }).invoice).toBe(id);
  expect(parseFinanceQuery({ invoice: "../4" }).invoice).toBeNull();
});

it("one invoice comes whole, with a voided payment beside the one that counts", async () => {
  const one = await ok(
    readInvoice(database().supabase, "47000000-0000-4000-8000-000000000004", log),
  );
  expect([one.paid, one.outstanding, one.lines.length]).toEqual([577.7, 577.7, 2]);
  expect(one.payments.map((p) => [p.amount, p.void_reason])).toEqual([
    [77, "Typed twice"],
    [577.7, null],
  ]);
  expect(
    await readInvoice(database().supabase, "47000000-0000-4000-8000-000000000099", log),
  ).toEqual({ kind: "not_found" });
});
