import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTH_TIMEOUT_MS } from "../../../lib/auth/config";
import type { Logger } from "../../../lib/log";
import { rowsOf } from "../../../lib/overview/read";
import { BinRows, type BinRow } from "./contract";

/** What was deleted, newest first (public.admin_recycle_bin); null: it couldn't be read. */
export const readBin = (supabase: SupabaseClient, entity: "brand" | "model", log: Logger) =>
  rowsOf<BinRow[]>(
    `bin_${entity}`,
    BinRows,
    log,
    async () =>
      await supabase
        .rpc("admin_recycle_bin", { p_entity: entity })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    undefined,
    "catalogue",
  );
