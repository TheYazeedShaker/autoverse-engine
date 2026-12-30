import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { Logger } from "../../lib/log";
import { ACCESS, GROUPS } from "./model";

// public.admin_staff_links, as the signed-in person: the database gives only the links they may see. Logs carry
// an outcome and a count, never an address or a word.

export const LinksAnswer = z.object({
  can_change: z.boolean(),
  links: z.array(
    z.object({
      id: z.string(),
      group: z.enum(GROUPS),
      name: z.string(),
      purpose: z.string(),
      audience: z.string(),
      languages: z.array(z.string()),
      url: z.string().startsWith("https://"),
      access: z.enum(ACCESS),
      offline: z.boolean(),
      hidden: z.boolean(),
      roles: z.array(z.string()).nullable(),
      counted_as: z.string().nullable(),
      updated_at: z.string(),
      check_ok: z.boolean().nullable(),
      checked_at: z.string().nullable(),
    }),
  ),
});
export type LinksAnswer = z.output<typeof LinksAnswer>;

export async function readStaffLinks(
  supabase: SupabaseClient,
  log: Logger,
): Promise<LinksAnswer | "missing" | "failed"> {
  const failed = (reason: string) => {
    log(reason === "PGRST202" ? "warn" : "error", "staff_links_read_failed", { reason });
    return reason === "PGRST202" ? "missing" : "failed";
  };
  try {
    const { data, error } = await supabase
      .rpc("admin_staff_links")
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    if (error) return failed(error.code || "none");
    const answer = LinksAnswer.safeParse(data);
    if (!answer.success) return failed("shape");
    log("info", "staff_links_read", { rows: answer.data.links.length });
    return answer.data;
  } catch (err) {
    return failed(err instanceof Error ? err.name : "unknown");
  }
}
