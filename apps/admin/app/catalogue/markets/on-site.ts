import type { SupabaseClient } from "@supabase/supabase-js";
import { readOpenNow } from "../../../lib/brochures/offline";
import { readBrochures } from "../../../lib/brochures/read";
import type { Logger } from "../../../lib/log";
import { brochuresOf } from "../brochures";
import { readLinks, type CarAnswer } from "../read";

/**
 * The markets where a car has a live brochure, the ones the brochure site draws from its own files too: the
 * database doesn't know those, so it can't keep a market for them. unknown: somebody couldn't be asked.
 * not_connected: this admin has no brochure site to ask.
 */
export type OnSite = { kind: "ok"; markets: string[] } | { kind: "unknown" | "not_connected" };

export async function brochuresOnSite(
  supabase: SupabaseClient,
  car: Pick<CarAnswer, "id" | "name_en" | "brand_slug" | "brand_name">,
  log: Logger,
): Promise<OnSite> {
  const [open, rows, links] = await Promise.all([
    readOpenNow(supabase, log),
    readBrochures(supabase, log, car.id),
    readLinks(supabase, car.id, log),
  ]);
  if (open === "not_connected") return { kind: "not_connected" };
  if (!open || !rows || rows === "missing" || links.kind !== "ok") return { kind: "unknown" };
  const live = brochuresOf(car, rows, open, links.data, null).filter(
    (b) => b.state === "published",
  );
  return { kind: "ok", markets: live.flatMap((b) => b.market ?? []) };
}
