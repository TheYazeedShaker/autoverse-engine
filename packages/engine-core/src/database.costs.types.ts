// Typed costs, as staff may change them (supabase/migrations/20261231280000_costs.sql). The writes are in
// database.types.ts, with admin-mutate's others; the reads in database.commercial-reads.types.ts.

import type { TypedCostCategory } from "./database.types";

export const TYPED_COST_CATEGORIES = [
  "railway",
  "supabase",
  "vercel",
  "domains",
  "production",
  "salaries",
  "other",
] as const satisfies readonly TypedCostCategory[];

export const COST_NOTE_MAX_LENGTH = 2000;
/** The most pounds a dollar can be set to buy. */
export const FX_RATE_MAX = 10_000;
