import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readCommercial } from "../../lib/commercial/read";
import type { Logger } from "../../lib/log";

// The price book (public.admin_price_book). value_withheld: our own details and the bank details, for a
// role that may not change finance.

export const PriceBookRows = z.array(
  z.object({
    key: z.string(),
    value: z.unknown(),
    value_withheld: z.boolean(),
    label: z.string(),
  }),
);
export type PriceBookRow = z.output<typeof PriceBookRows>[number];

export const readPriceBook = (supabase: SupabaseClient, log: Logger) =>
  readCommercial(
    "admin_price_book",
    PriceBookRows,
    log,
    async (deadline) => await supabase.rpc("admin_price_book").retry(false).abortSignal(deadline),
  );
