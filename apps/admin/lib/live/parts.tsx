import type { SupabaseClient } from "@supabase/supabase-js";
import { Button } from "@autoverse/ui";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { configuratorOrigin } from "../../app/catalogue/configurator";
import type { StaffMember } from "../auth/decide";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../flags";
import { TRACE_HEADER, type Logger } from "../log";
import { mayRead } from "../overview/read";
import { shellAreas } from "../shell/context";

// What Where it's shown puts around its figures.

export const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";

export interface Doors {
  /** Cars and brands are links: the person may open the Catalogue, and it is switched on. */
  catalogue: boolean;
  /** The person may change this area. */
  editor: boolean;
  /** This area's page in today's admin, for a person who may change it there. */
  change: string | null;
}

export async function readDoors(
  staff: StaffMember,
  path: string,
  supabase: SupabaseClient,
  log: Logger,
): Promise<Doors> {
  const trace = (await headers()).get(TRACE_HEADER) ?? undefined;
  const [{ areas }, carsOn, editor] = await Promise.all([
    shellAreas(staff),
    isFlagEnabled(FLAGS.adminCars, ADMIN_DISTINCT_ID, trace),
    mayRead(supabase, staff, "distribution", log, "w"),
  ]);
  const origin = configuratorOrigin();
  return {
    catalogue: carsOn && areas.includes("catalogue"),
    editor: editor === true,
    change: editor === true && origin ? `${origin}${path}` : null,
  };
}

/** One thing that is missing or went wrong, with a way to try again when that can help. */
export function Notice({ retry, children }: { retry?: string; children: ReactNode }) {
  return (
    <div role={retry ? "alert" : "status"} className={`${PANEL} flex flex-wrap items-center gap-3`}>
      <p className={`me-auto ${retry ? "text-admin-error" : "text-admin-ink-muted"}`}>{children}</p>
      {retry ? (
        <Button asChild variant="secondary" className="min-h-11">
          {/* A plain link: a full load, so the reads run again. */}
          <a href={retry}>Try again</a>
        </Button>
      ) : null}
    </div>
  );
}
