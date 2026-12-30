import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { Logger } from "../log";

// The market switcher's markets (D32, A3b): every market any brand sells in, read from the
// catalogue's brand_markets (read-only, under the person's own JWT: brand_markets_staff_read lets
// active staff at aal2 read every row). A market is its ISO 3166-1 code; its name comes from the
// browser-independent Intl region names, so nothing here names a real market.

export interface Market {
  code: string;
  name: string;
}

/**
 * The most rows one read returns: the API's own cap (PostgREST's max-rows, 1000 on Supabase), which
 * cuts a longer answer short without saying so. A full answer may have been cut, so it is logged
 * (shell_markets_truncated, alerted): the switcher then shows fewer markets, never more. The fix
 * when brand_markets grows that far is a distinct-markets read in the database.
 */
export const MARKET_ROW_LIMIT = 1000;

const MarketRows = z
  .array(z.object({ market_code: z.string().regex(/^[A-Z]{2}$/) }))
  .max(MARKET_ROW_LIMIT);

const regionNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" });

export function marketName(code: string): string {
  return regionNames.of(code) ?? code;
}

/** The distinct markets, by name; null when they can't be read (the switcher then says so). */
export const readMarkets = cache(
  async (supabase: SupabaseClient, log: Logger): Promise<Market[] | null> => {
    try {
      const { data, error } = await supabase
        .from("brand_markets")
        .select("market_code")
        .limit(MARKET_ROW_LIMIT)
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
      if (error) {
        log("error", "shell_markets_failed", { reason: "markets_lookup_failed" });
        return null;
      }
      const rows = MarketRows.safeParse(data);
      if (!rows.success) {
        log("error", "shell_markets_failed", { reason: "markets_shape" });
        return null;
      }
      if (rows.data.length === MARKET_ROW_LIMIT) {
        log("error", "shell_markets_truncated", { rows: rows.data.length });
      }
      const codes = [...new Set(rows.data.map((r) => r.market_code))];
      return codes
        .map((code) => ({ code, name: marketName(code) }))
        .sort((a, b) => a.name.localeCompare(b.name, "en"));
    } catch (err) {
      log("error", "shell_markets_failed", { reason: err instanceof Error ? err.name : "unknown" });
      return null;
    }
  },
);
