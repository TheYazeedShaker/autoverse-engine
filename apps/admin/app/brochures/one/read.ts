import type { SupabaseClient } from "@supabase/supabase-js";
import { readCommercial } from "../../../lib/commercial/read";
import type { Logger } from "../../../lib/log";
import type { BrochureIds } from "../query";
import { Stored } from "./shape";

/** Where one brochure's page stands and who did what (20261231500000_brochure_publish.sql), for whoever reads brochures. */
export const readStored = (supabase: SupabaseClient, ids: BrochureIds, log: Logger) =>
  readCommercial(
    "admin_brochure",
    Stored,
    log,
    async (deadline) =>
      await supabase
        .rpc("admin_brochure", {
          p_brand_id: ids.brand,
          p_market: ids.market,
          p_model_id: ids.model,
        })
        .retry(false)
        .abortSignal(deadline),
  );
