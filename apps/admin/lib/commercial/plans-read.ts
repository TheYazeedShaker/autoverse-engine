import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Logger } from "../log";
import { readCommercial } from "./read";

// The plans, the features and what each plan includes (public.admin_plans). Prices are null, and
// money_withheld true, for a role that may not see amounts.

const amount = z.number().nonnegative().nullable();

export const PlansDocument = z.object({
  money_withheld: z.boolean(),
  plans: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string().nullable(),
      price_monthly: amount,
      price_yearly: amount,
      currency: z.enum(["USD", "EGP"]).nullable(),
      active: z.boolean(),
      contracts: z.number().int().nonnegative(),
      features: z.record(z.string(), z.unknown()),
    }),
  ),
  products: z.array(z.object({ key: z.string(), name: z.string() })),
  features: z.array(
    z.object({
      key: z.string(),
      product_key: z.string(),
      label: z.string(),
      kind: z.enum(["flag", "number", "choice"]),
      help: z.string().nullable(),
    }),
  ),
});
export type PlansDocument = z.output<typeof PlansDocument>;

export const readPlans = (supabase: SupabaseClient, log: Logger) =>
  readCommercial(
    "admin_plans",
    PlansDocument,
    log,
    async (deadline) => await supabase.rpc("admin_plans").retry(false).abortSignal(deadline),
  );
