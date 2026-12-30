import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import { askFailing } from "../../lib/cars/answers";
import type { Logger } from "../../lib/log";
import { rowsOf } from "../../lib/overview/read";
import { ALERTS_READ } from "../../lib/overview/sections";

// The System page's reads, as the signed-in person; the database checks the role and leaves out what it
// may not see. Each has a deadline, no retry, and its own answer: "missing" when the database doesn't have
// the function yet, null when it failed. Logs have a reason code, never an address or a car.

const maybe = z.string().nullable();
const count = z.number().int().nonnegative();
/** PostgREST's own row cap: a full answer may have been cut, and is refused. */
const ROWS = 999;

const Failing = z.array(
  z.object({ brand_id: z.string(), model_id: z.string(), since: z.string() }),
);
const Open = z.array(
  z.object({
    id: z.number(),
    at: z.string(),
    kind: z.enum(["drop", "silent", "spike", "problems", "pictures"]),
    brand_id: maybe,
    model_id: maybe,
  }),
);
const Daily = z
  .array(
    z.object({
      brand_id: z.string(),
      model_id: z.string(),
      days: z.array(z.object({ day: z.string(), checks: count, ok: count })),
    }),
  )
  .max(ROWS);
const Alerts = z.array(
  z.object({
    id: z.number(),
    at: z.string(),
    level: z.enum(["info", "warning", "bad"]),
    title: z.string(),
    body: maybe,
    read: z.boolean(),
  }),
);
const Emails = z.object({
  paused: z.boolean(),
  until: maybe,
  kinds: z.record(z.string(), z.boolean()),
  recipients: z.array(
    z.object({
      address: maybe,
      on: z.boolean(),
      kinds: z.array(z.string()).nullable(),
      left: z.boolean(),
    }),
  ),
});
const flag = z.enum(["country", "many_refused", "no_access"]);
const person = {
  at: z.string(),
  email: maybe,
  known: z.boolean(),
  staff: z.boolean(),
  org_id: maybe,
  org: maybe,
  country: maybe,
  city: maybe,
};
const SignIns = z
  .object({
    emails: z.boolean(),
    names: z.boolean(),
    counts: z.object({ signed_in: count, seen: count, refused: count, no_access: count }),
    questions: z.array(z.object({ ...person, flag, times: count, expected: z.array(z.string()) })),
    sign_ins: z.array(
      z.object({
        ...person,
        kind: z.enum(["signed_in", "seen", "refused", "no_access"]),
        flag: flag.nullable(),
        review: z.enum(["fine", "signed_out"]).nullable(),
      }),
    ),
    clients: z.array(z.object({ id: z.string(), name: maybe, countries: z.array(z.string()) })),
  })
  .nullable();

export type FailingRow = z.output<typeof Failing>[number];
export type OpenRow = z.output<typeof Open>[number];
export type DailyRow = z.output<typeof Daily>[number];
export type AlertRow = z.output<typeof Alerts>[number];
export type AlertEmails = z.output<typeof Emails>;
export type SignInsAnswer = NonNullable<z.output<typeof SignIns>>;

export const CHECK_DAYS = 14;
const SIGN_IN_DAYS = 7;

export type Answer<T> = T | "missing" | null;

const deadline = () => AbortSignal.timeout(AUTH_TIMEOUT_MS);

const failingRows = (supabase: SupabaseClient, log: Logger) =>
  rowsOf<FailingRow[], "missing">(
    "failing",
    Failing,
    log,
    () => askFailing(supabase),
    "missing",
    "system",
  );
const openRows = (supabase: SupabaseClient, log: Logger) =>
  rowsOf<OpenRow[], "missing">(
    "open",
    Open,
    log,
    async () => await supabase.rpc("admin_ops_open_problems").retry(false).abortSignal(deadline()),
    "missing",
    "system",
  );

/** What is wrong now, alone: the Overview's first line says what this page's does. */
export async function readProblems(supabase: SupabaseClient, log: Logger) {
  const [failing, open] = await Promise.all([failingRows(supabase, log), openRows(supabase, log)]);
  return { failing, open };
}

export async function readSystem(supabase: SupabaseClient, log: Logger) {
  const rows = <T>(
    source: string,
    schema: z.ZodType<T>,
    read: Parameters<typeof rowsOf<T, "missing">>[3],
  ): Promise<Answer<T>> => rowsOf(source, schema, log, read, "missing", "system");
  const [failing, open, daily, alerts, emails, nGen] = await Promise.all([
    failingRows(supabase, log),
    openRows(supabase, log),
    rows<DailyRow[]>(
      "checks",
      Daily,
      async () =>
        await supabase
          .rpc("admin_ops_uptime_daily", { p_days: CHECK_DAYS })
          .retry(false)
          .abortSignal(deadline()),
    ),
    rows<AlertRow[]>(
      "alerts",
      Alerts,
      async () =>
        await supabase
          .rpc("admin_ops_alerts", { p_limit: ALERTS_READ })
          .retry(false)
          .abortSignal(deadline()),
    ),
    rows<AlertEmails>(
      "emails",
      Emails,
      async () =>
        await supabase.rpc("admin_ops_alert_settings").retry(false).abortSignal(deadline()),
    ),
    // N-Gen's answer is null where it keeps no sign-ins, and a failed read is null too: told apart here.
    rows<{ data: SignInsAnswer | null }>(
      "sign_ins",
      SignIns.transform((data) => ({ data })),
      async () =>
        await supabase
          .rpc("admin_ngen_sign_ins", { p_days: SIGN_IN_DAYS })
          .retry(false)
          .abortSignal(deadline()),
    ),
  ]);
  return { failing, open, daily, alerts, emails, nGen };
}

/** What somebody put away and is still open: asked for only where it can be brought back. */
export const readPutAway = (supabase: SupabaseClient, log: Logger) =>
  rowsOf<OpenRow[], "missing">(
    "put_away",
    Open,
    log,
    async () =>
      await supabase.rpc("admin_ops_put_away_problems").retry(false).abortSignal(deadline()),
    "missing",
    "system",
  );
