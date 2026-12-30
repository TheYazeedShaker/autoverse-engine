import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../../lib/auth/config";
import type { Logger } from "../../../lib/log";
import { rowsOf } from "../../../lib/overview/read";

// N-Gen's figures (public.admin_ngen_analytics), read as the signed-in person. The database decides what
// they get: cost is in the answer only for a role that may change finance, names only for one that reads
// clients. An amount that comes with `money: false` is a broken answer, and is refused whole.

const count = z.number().nonnegative();
const text = z.string().nullable();
/** N-Gen's own arithmetic can leave a hair under 0; the database gives numbers, not words. */
const usd = z.number().nullable().optional();

const Answer = z
  .object({
    days: count,
    money: z.boolean(),
    names: z.boolean(),
    groups: z.array(
      z.object({
        day: z.iso.date(),
        org: z.string(),
        actor: z.string(),
        action: z.string(),
        tool: text,
        size: text,
        wide: count.nullable(),
        car: text,
        n: count,
        tokens: z.number().nullable(),
        usd,
        plan_usd: usd,
      }),
    ),
    failed: z.array(
      z.object({
        at: z.string(),
        org: z.string(),
        actor: z.string(),
        action: z.string(),
        reason: text,
      }),
    ),
    clients: z.array(
      z.object({
        id: z.string(),
        name: text,
        internal: z.boolean(),
        status: text,
        ends: text,
        week: z.number(),
        used: z.number().nullable(),
        left: z.number().nullable(),
        period_to: text,
      }),
    ),
    people: z.record(z.string(), z.string()),
    token_usd: usd,
  })
  .refine(
    (a) =>
      a.money ||
      (a.token_usd === undefined &&
        a.groups.every((g) => g.usd === undefined && g.plan_usd === undefined)),
  );
export type NgenAnswer = z.output<typeof Answer>;

export type NgenRead = NgenAnswer | "missing" | null;

/** The last `days` days, for every client or one. "missing": the read, or N-Gen's own, isn't there. */
export async function readNgen(
  supabase: SupabaseClient,
  days: number,
  client: string | null,
  log: Logger,
): Promise<NgenRead> {
  const answer = await rowsOf<{ value: NgenAnswer | null }, "missing">(
    "ngen",
    Answer.nullable().transform((value) => ({ value })),
    log,
    async () =>
      await supabase
        .rpc("admin_ngen_analytics", { p_days: days, p_org_id: client })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing",
    "analytics",
  );
  if (!answer || answer === "missing") return answer;
  return answer.value ?? "missing";
}
