import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { nameOf } from "../../app/analytics/words";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import { directoryOf, type CarSide, type Scope } from "../cars/directory";
import type { Logger } from "../log";
import { rowsOf } from "./read";

// Opens in the last hour and the last 24 (public.admin_analytics_live), for the market in the top bar.
// Read when the page is, and again only when somebody presses Refresh.

const moment = z.string().refine((at) => !Number.isNaN(Date.parse(at)));
const Opens = z.array(
  z.object({
    at: moment,
    brand_id: z.string(),
    model_id: z.string(),
    opens: z.number().int().nonnegative(),
  }),
);
const Live = z.object({
  hours_from: moment,
  newest: moment.nullable(),
  minutes: Opens,
  hours: Opens,
});
export type LiveOpens = z.output<typeof Live>;

export const readLiveOpens = (supabase: SupabaseClient, log: Logger) =>
  rowsOf<LiveOpens, "missing">(
    "live",
    Live,
    log,
    async () =>
      await supabase
        .rpc("admin_analytics_live")
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing",
  );

const HOUR_MS = 3_600_000;
const HOURS = 24;
const TOP = 5;

export interface LiveView {
  lastHour: number;
  lastDay: number;
  /** Each of the 24 hours, the one now last; an hour with none is 0. */
  hours: { at: string; opens: number }[];
  /** The cars opened most in the 24 hours. */
  top: { key: string; name: string; brand: string; car: string; opens: number }[];
  /** The last thing any visitor did, on any car. */
  newest: string | null;
}

export function liveView(data: LiveOpens, has: Scope["has"], sides: readonly CarSide[]): LiveView {
  const mine = (rows: LiveOpens["hours"]) => rows.filter((r) => has(r.brand_id, r.model_id));
  const sum = (rows: LiveOpens["hours"]) => rows.reduce((n, r) => n + r.opens, 0);
  const day = mine(data.hours);
  const first = Date.parse(data.hours_from);
  const directory = directoryOf(sides, false);
  const cars = new Map<string, LiveView["top"][number]>();
  for (const r of day) {
    const car = directory.carParam(r.brand_id, r.model_id);
    const side = sides.find((s) => s.brandKey === r.brand_id && s.modelKey === r.model_id);
    const was = cars.get(car);
    cars.set(car, {
      key: car,
      car,
      name: was?.name ?? side?.modelName ?? nameOf(r.model_id, "model"),
      brand: was?.brand ?? side?.brand?.name ?? side?.brandName ?? nameOf(r.brand_id, "brand"),
      opens: (was?.opens ?? 0) + r.opens,
    });
  }
  return {
    lastHour: sum(mine(data.minutes)),
    lastDay: sum(day),
    hours: Array.from({ length: HOURS }, (_, i) => {
      const at = first + i * HOUR_MS;
      return {
        at: new Date(at).toISOString(),
        opens: sum(day.filter((r) => Date.parse(r.at) === at)),
      };
    }),
    top: [...cars.values()]
      .sort((a, b) => b.opens - a.opens || a.name.localeCompare(b.name, "en"))
      .slice(0, TOP),
    newest: data.newest,
  };
}
