import "server-only";
import { createClient } from "@supabase/supabase-js";
import { requestLogger } from "../../lib/auth/server";
import { supabaseConfig, timedFetch } from "../../lib/auth/config";
import { ReportByLink } from "../clients/report/shape";

// One report by its private link's key (public.client_report_by_link), as nobody: with the public key alone and never
// the session of whoever is signed in here, because the function is for a visitor and for nothing else. The database
// keeps only the key's fingerprint and says null for any key that doesn't open a report, never why.

export type LinkRead =
  { kind: "ok"; report: NonNullable<ReportByLink> } | { kind: "closed" | "failed" };

const KEY = /^[0-9a-f]{64}$/;

export async function readByLink(key: unknown): Promise<LinkRead> {
  if (typeof key !== "string" || !KEY.test(key)) return { kind: "closed" };
  const log = await requestLogger();
  const failed = (reason: string): LinkRead => {
    log("error", "report_link_failed", { reason });
    return { kind: "failed" };
  };
  const config = supabaseConfig();
  if (!config) return failed("not_configured");
  const visitor = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: timedFetch() },
  });
  try {
    const { data, error } = await visitor.rpc("client_report_by_link", { p_key: key }).retry(false);
    if (error) return failed(error.code || "unreachable");
    const parsed = ReportByLink.safeParse(data);
    if (!parsed.success) return failed("shape");
    return parsed.data ? { kind: "ok", report: parsed.data } : { kind: "closed" };
  } catch (err) {
    return failed(err instanceof Error ? err.name : "unknown");
  }
}
