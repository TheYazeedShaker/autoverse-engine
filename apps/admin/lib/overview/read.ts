import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { StaffMember } from "../auth/decide";
import type { StaffAccess, StaffArea } from "../auth/roles";
import { AreaRole } from "../auth/staff";
import type { Logger } from "../log";

// What the Overview's and the Analytics page's reads share (A6, A19b): one answer, checked and logged, and whether the person may read
// an area.

/** hidden: the person may not read it. failed: it couldn't be read. */
export type Loaded<T> = { state: "hidden" } | { state: "failed" } | { state: "ok"; data: T };

/** The database has no such function (yet): PostgREST's own code. */
const NO_SUCH_FUNCTION = "PGRST202";

/** Whose read it is: the log events carry its name (overview_read_failed, analytics_read_failed). */
type Page =
  "overview" | "analytics" | "catalogue" | "distribution" | "protection" | "brochures" | "system";

interface Answer {
  data: unknown;
  error: { code?: string } | null;
}

/**
 * One read's rows, or null when it failed (logged with a reason code, never the message). With
 * `missing`, a function the database doesn't have answers that instead, and isn't an error.
 */
export async function rowsOf<T, M = never>(
  source: string,
  schema: z.ZodType<T>,
  log: Logger,
  read: () => Promise<Answer>,
  missing?: M,
  page: Page = "overview",
): Promise<T | M | null> {
  const failed = (reason: string) => {
    log("error", `${page}_read_failed`, { source, reason });
    return null;
  };
  try {
    const { data, error } = await read();
    if (error?.code === NO_SUCH_FUNCTION && missing !== undefined) {
      log("warn", `${page}_read_missing`, { source });
      return missing;
    }
    if (error) return failed(error.code || "unreachable");
    const parsed = schema.safeParse(data);
    return parsed.success ? parsed.data : failed("shape");
  } catch (err) {
    return failed(err instanceof Error ? err.name : "unknown");
  }
}

/** Whether the person may read an area (or change it), asked of the database; null when it couldn't answer. */
export async function mayRead(
  supabase: SupabaseClient,
  staff: StaffMember,
  area: StaffArea,
  log: Logger,
  page: Page = "overview",
  access: StaffAccess = "r",
): Promise<boolean | null> {
  const role = await rowsOf<{ value: string | null }>(
    `area_${area}`,
    AreaRole.transform((value) => ({ value })),
    log,
    async () =>
      await supabase
        .rpc("staff_role_for", { p_area: area, p_access: access })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    undefined,
    page,
  );
  return role && role.value === staff.role;
}

export async function ifAllowed<T>(
  allowed: boolean | null,
  load: () => Promise<Loaded<T>>,
): Promise<Loaded<T>> {
  if (allowed === null) return { state: "failed" };
  return allowed ? load() : { state: "hidden" };
}
