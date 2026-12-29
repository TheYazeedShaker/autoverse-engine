import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { Logger } from "../../lib/log";
import { rowsOf } from "../../lib/overview/read";
import { parseAnalyticsQuery } from "../analytics/query";
import type { OpensRow } from "./model";

/** PostgREST's own row cap: a full answer may have been cut, and is refused. */
const ROWS = 1000;
const Rows = z
  .array(
    z.object({
      brand_id: z.string(),
      model_id: z.string(),
      top_sites: z.record(z.string(), z.number().nonnegative()),
    }),
  )
  .max(ROWS - 1);

/** Opens by website for each car, the last 30 days as Analytics counts them; null when it failed. */
export function readOpens(supabase: SupabaseClient, log: Logger): Promise<OpensRow[] | null> {
  const { from, to } = parseAnalyticsQuery({}, new Date());
  return rowsOf<OpensRow[]>(
    "opens",
    Rows,
    log,
    async () =>
      await supabase
        .rpc("admin_analytics_period_totals", { p_from: from, p_to: to })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    undefined,
    "distribution",
  );
}
