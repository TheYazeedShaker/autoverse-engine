import { daysBetween, nextDay } from "../../../lib/commercial/words";
import { shiftDay } from "../query";
import { ngenCopy as copy, REASONS } from "./copy";
import type { NgenAnswer } from "./read";

// N-Gen's rows into the figures, by the current admin's own rules (NMESIS backend/studioAnalytics.js and
// admin-studio-analytics.html), so both say the same. Pure.

// Work that is part of making a picture and is not a picture itself.
const CHECKING = /^(Key visual check|Image check|Check again|Auto Correct: checking)$/;
const PLANNING =
  /^(Smart prompt|Improve my notes|Creative directions|Story plan|Auto Retouch|Auto Correct: (?!fixing))/;
const PART_OF_A_PICTURE = "Auto Correct: fixing";
const TOOLS: [RegExp, string][] = [
  [/^(Fix details|Auto Correct|Improve my notes|Precision repair)/, "Precision Edit"],
  [/^Upscale/, "Upscale"],
  [/^Key visual/, "Generate"],
];

export function toolName(action: string, tool: string | null): string {
  if (tool === "refine") return "Refine";
  return TOOLS.find(([match]) => match.test(action))?.[1] ?? action;
}

/** The size that was asked for; an old picture's is read from its longest side. */
export function sizeName(size: string | null, wide: number | null): string | null {
  if (size) return size.toUpperCase();
  if (!wide) return null;
  if (wide >= 7000) return "8K";
  if (wide >= 3800) return "4K";
  return wide >= 1900 ? "2K" : "1K";
}

export interface Cost {
  make: number;
  plan: number;
  check: number;
}
export interface Row {
  day: string;
  client: string;
  person: string;
  tool: string;
  size: string | null;
  car: string | null;
  pictures: number;
  tokens: number;
  /** Whether an AI service charged us for it. */
  paid: boolean;
  /** null: the reader may not see an amount. */
  cost: Cost | null;
}

export function rowsFrom(answer: NgenAnswer): Row[] {
  return answer.groups.map((g) => {
    const [usd, plan] = [g.usd ?? 0, g.plan_usd ?? 0];
    const step = CHECKING.test(g.action) ? "check" : PLANNING.test(g.action) ? "plan" : null;
    return {
      day: g.day,
      client: g.org,
      person: g.actor,
      tool: toolName(g.action, g.tool),
      size: sizeName(g.size, g.wide),
      car: g.car || null,
      pictures: step || g.action === PART_OF_A_PICTURE ? 0 : g.n,
      tokens: g.tokens ?? 0,
      paid: usd > 0,
      cost: answer.money
        ? {
            make: step ? 0 : usd - plan,
            plan: step === "plan" ? usd : step ? 0 : plan,
            check: step === "check" ? usd : 0,
          }
        : null,
    };
  });
}

export interface Failure {
  at: string;
  client: string;
  person: string;
  tool: string;
  why: string | null;
}

/** A picture's own steps fail with it; the picture is listed once. */
export const failuresFrom = (answer: NgenAnswer): Failure[] =>
  answer.failed
    .filter((f) => !CHECKING.test(f.action) && !/^Auto Correct: /.test(f.action))
    .map((f) => ({
      at: f.at,
      client: f.org,
      person: f.actor,
      tool: toolName(f.action, null),
      why: (f.reason && REASONS[f.reason]) ?? null,
    }));

/** The database gives at most this many, over every client. */
export const FAILED_MOST = 500;

const sum = <T>(rows: readonly T[], of: (row: T) => number) => rows.reduce((n, r) => n + of(r), 0);
const costOf = (r: Row) => (r.cost ? r.cost.make + r.cost.plan + r.cost.check : 0);

export interface Money {
  cost: number;
  /** For each picture an AI service charged for; one made on a client's own key would hide the real price. */
  each: number | null;
  /** null: no token price is set. */
  value: number | null;
  /** In percent; null when no token was used, or none has a price. */
  margin: number | null;
}

export function moneyOf(rows: readonly Row[], tokenUsd: number | null | undefined): Money {
  const cost = sum(rows, costOf);
  const paid = sum(rows, (r) => (r.paid ? r.pictures : 0));
  const value = tokenUsd ? sum(rows, (r) => r.tokens) * tokenUsd : null;
  return {
    cost,
    each: paid > 0 ? cost / paid : null,
    value,
    margin: value ? Math.round((1 - cost / value) * 100) : null,
  };
}

export const stepsOf = (rows: readonly Row[]) =>
  (["make", "plan", "check"] as const)
    .map((key) => ({ key, usd: sum(rows, (r) => r.cost?.[key] ?? 0) }))
    .filter((s) => s.usd > 0);

export interface Totals {
  tokens: number;
  pictures: number;
  people: number;
  /** Clients that used a token. */
  users: number;
  failed: number;
  /** Of everything asked for, in percent. */
  failedShare: number;
  asked: number;
}

export function totalsOf(rows: readonly Row[], failed: readonly Failure[]): Totals {
  const pictures = sum(rows, (r) => r.pictures);
  const asked = pictures + failed.length;
  return {
    tokens: sum(rows, (r) => r.tokens),
    pictures,
    people: new Set(rows.filter((r) => r.pictures > 0).map((r) => r.person)).size,
    users: new Set(rows.filter((r) => r.tokens > 0).map((r) => r.client)).size,
    failed: failed.length,
    failedShare: asked > 0 ? (failed.length / asked) * 100 : 0,
    asked,
  };
}

/** Pictures by what `key` says, the most first; what wasn't recorded is last. */
export function rankedBy(
  rows: readonly Row[],
  key: (row: Row) => string | null,
): { key: string | null; pictures: number }[] {
  const by = new Map<string | null, number>();
  for (const r of rows) if (r.pictures > 0) by.set(key(r), (by.get(key(r)) ?? 0) + r.pictures);
  return [...by]
    .map(([k, pictures]) => ({ key: k, pictures }))
    .sort((a, b) => Number(a.key === null) - Number(b.key === null) || b.pictures - a.pictures);
}

/** One for each day of the period, today last; a day with nothing is a true 0. */
export function daysOf(rows: readonly Row[], days: number, today: string) {
  const made = new Map<string, number>();
  for (const r of rows) made.set(r.day, (made.get(r.day) ?? 0) + r.pictures);
  return Array.from({ length: days }, (_, i) => {
    const day = shiftDay(today, i + 1 - days);
    return { day, pictures: made.get(day) ?? 0 };
  });
}

export type NgenClient = NgenAnswer["clients"][number];

export interface Allowance {
  has: number;
  used: number;
  left: number;
  /** null: a trial's are for the whole trial, and nothing renews without a running contract. */
  renewsOn: string | null;
}

export function allowanceOf(c: NgenClient): Allowance | null {
  if (c.used === null || c.left === null) return null;
  const runs = c.status === "active" || c.status === "past_due";
  return {
    has: c.used + c.left,
    used: c.used,
    left: c.left,
    renewsOn: runs && c.period_to ? nextDay(c.period_to) : null,
  };
}

export type Lasts =
  | { kind: "none" | "empty" | "unused" }
  | { kind: "renews"; aDay: number }
  | { kind: "until"; day: string; aDay: number };

/** How long the tokens last at the last seven days' pace. */
export function lastsUntil(c: NgenClient, today: string): Lasts {
  const tokens = allowanceOf(c);
  if (!tokens) return { kind: "none" };
  if (tokens.left <= 0) return { kind: "empty" };
  if (c.week <= 0) return { kind: "unused" };
  const aDay = c.week / 7;
  const day = shiftDay(today, Math.min(36_500, Math.floor(tokens.left / aDay)));
  return tokens.renewsOn && day >= tokens.renewsOn
    ? { kind: "renews", aDay }
    : { kind: "until", day, aDay };
}

/** Within this many days is something to act on. */
export const SOON_DAYS = 14;

const running = (c: NgenClient) =>
  !c.internal && (c.status === "trial" || c.status === "active" || c.status === "past_due");

/** Pays for N-Gen, or tries it, and hasn't used a token of its allowance. */
export const neverUsed = (c: NgenClient) => {
  const tokens = running(c) ? allowanceOf(c) : null;
  return tokens !== null && tokens.has > 0 && tokens.used === 0;
};

/** The clients whose tokens are gone, or will be within 14 days: the soonest first. */
export function runningOut(
  clients: readonly NgenClient[],
  today: string,
): { client: NgenClient; day: string }[] {
  const soon: { client: NgenClient; day: string }[] = [];
  for (const client of clients.filter(running)) {
    const lasts = lastsUntil(client, today);
    if (lasts.kind === "empty") soon.push({ client, day: today });
    else if (lasts.kind === "until" && daysBetween(today, lasts.day) <= SOON_DAYS)
      soon.push({ client, day: lasts.day });
  }
  return soon.sort((a, b) => a.day.localeCompare(b.day));
}

/** Many didn't finish: at least 10, and at least 1 in 10 of what was asked. */
export const manyFailed = ({ failed, failedShare }: Totals) => failed >= 10 && failedShare >= 10;

export const personName = (answer: NgenAnswer, id: string) => answer.people[id] ?? copy.someone;
