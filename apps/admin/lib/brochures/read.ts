import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { Logger } from "../log";
import { BROCHURE_PARTS } from "./parts";
import { rowsOf } from "../overview/read";

// Where each car's brochure stands in each market (public.admin_brochures,
// 20261231160000_brochures_read.sql), as the signed-in person, for every page that shows it: the Brochures
// page and the Cars pages. The database checks the role. Never a brochure's words, figures or pictures.
//
// A brochure the brochure site draws from its own files isn't "published" here: open-list.ts has those.

const maybe = z.string().nullable();
const count = z.number().int().nonnegative();

const Row = z.object({
  /** null: it matches no car in the Catalogue. */
  model_id: maybe,
  /** null: no market is known. */
  market_code: maybe,
  /** Its ids in the current admin's brochure pages. */
  brand_key: maybe,
  model_key: maybe,
  state: z.enum(["published", "in_progress", "taken_down", "none"]),
  published_at: maybe,
  /** Published, and its content was saved after that. */
  changed_since: z.boolean(),
  /** Its public address: /brands/<page_brand>/<page_model>. */
  page_brand: maybe,
  page_model: maybe,
  /** From the stored rows alone: an empty list doesn't mean ready to publish. */
  missing: z.array(z.enum(BROCHURE_PARTS)),
  sections_without_headline: count,
  photo_count: count,
  figures_confirmed: count,
  figures_waiting: count,
});
export type BrochureRow = z.output<typeof Row>;

/** PostgREST's own row cap: a full answer may have been cut, so it isn't used. */
const Rows = z.array(Row).max(999);

/** Every car's rows, or one car's. "missing": the database doesn't have the function yet. null: it failed. */
/** Asked once for each request and car, however many parts of the page read the answer. */
export const readBrochures = cache(
  (
    supabase: SupabaseClient,
    log: Logger,
    carId?: string,
  ): Promise<BrochureRow[] | "missing" | null> =>
    rowsOf<BrochureRow[], "missing">(
      "brochures",
      Rows,
      log,
      async () =>
        await supabase
          .rpc("admin_brochures", carId ? { p_model_id: carId } : {})
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      "missing",
      "brochures",
    ),
);
