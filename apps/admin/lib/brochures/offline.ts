import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { z } from "zod";
import { readCommercial } from "../commercial/read";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../flags";
import type { Logger } from "../log";
import { readOpenList, type OpenBrochure } from "./open-list";

// The brochures taken fully offline in this admin (public.admin_brochures_offline,
// 20261231500000_brochure_publish.sql). The brochure site's own list doesn't know them, so every page that asks what is
// live asks here. Also while admin_brochure_publish is off or nobody can say: what is offline stays offline.

const Offline = z.array(
  z.object({
    brand_key: z.string(),
    market_code: z.string(),
    page_brand: z.string().nullable(),
    page_model: z.string(),
  }),
);
export type OfflineBrochure = z.output<typeof Offline>[number];

/** Each brochure's own page is switched on. */
export const brochurePagesOn = () => isFlagEnabled(FLAGS.adminBrochurePublish, ADMIN_DISTINCT_ID);

/** The site's own pages that still show. Pure. */
export const stillOpen = (
  open: readonly OpenBrochure[],
  offline: readonly OfflineBrochure[],
): OpenBrochure[] =>
  open.filter(
    (page) => !offline.some((o) => o.page_brand === page.brand && o.page_model === page.model),
  );

/** The site's own list without what was taken offline; null when either couldn't be read: nobody guesses. */
export const readOpenNow = cache(
  async (
    supabase: SupabaseClient,
    log: Logger,
  ): Promise<OpenBrochure[] | "not_connected" | null> => {
    const open = await readOpenList(log);
    if (open === null || open === "not_connected") return open;
    const offline = await readCommercial(
      "admin_brochures_offline",
      Offline,
      log,
      async (deadline) =>
        await supabase.rpc("admin_brochures_offline").retry(false).abortSignal(deadline),
    );
    // Without the function nothing can have been taken offline.
    if (offline.kind === "missing") return open;
    return offline.kind === "ok" ? stillOpen(open, offline.data) : null;
  },
);
