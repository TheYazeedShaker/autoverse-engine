import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { Logger } from "../../lib/log";
import { rowsOf } from "../../lib/overview/read";
import { ChangeRows, type Change } from "../../lib/overview/sections";
import { PAGE_SIZE, type ChangesQuery } from "./query";

// One page of the change log (public.admin_audit_log), as the signed-in person. The database decides
// which rows, amounts and names they get; nothing is filtered or added here. staff-admin's rows name
// the person only by id, so their names are read from profiles, which gives the same people the same
// names it does on the Staff page.

export type Trail =
  { state: "ok"; rows: Change[]; more: boolean } | { state: "missing" } | { state: "failed" };

const Names = z.array(z.object({ id: z.string(), display_name: z.string().nullable() }));
const ACCOUNT = "auth.users";

export async function readTrail(
  supabase: SupabaseClient,
  query: ChangesQuery,
  log: Logger,
): Promise<Trail> {
  const rows = await rowsOf(
    "audit_trail",
    ChangeRows,
    log,
    async () =>
      await supabase
        .rpc("admin_audit_log", {
          p_from: query.from,
          p_to: query.to,
          p_kind: query.area,
          p_before_id: query.before,
          p_limit: PAGE_SIZE + 1, // one more, to know whether there is a next page
        })
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing" as const,
  );
  if (rows === "missing") return { state: "missing" };
  if (rows === null) return { state: "failed" };
  const page = rows.slice(0, PAGE_SIZE);
  return { state: "ok", rows: await named(supabase, page, log), more: rows.length > PAGE_SIZE };
}

async function named(supabase: SupabaseClient, rows: Change[], log: Logger): Promise<Change[]> {
  const ids = [
    ...new Set(
      rows.flatMap((r) => (r.entity_type === ACCOUNT && r.entity_id ? [r.entity_id] : [])),
    ),
  ];
  if (ids.length === 0) return rows;
  const people = await rowsOf(
    "audit_trail_names",
    Names,
    log,
    async () =>
      await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", ids)
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
  );
  const names = new Map(people?.map((p) => [p.id, p.display_name]));
  return rows.map((r) =>
    r.entity_type === ACCOUNT ? { ...r, entity_label: names.get(r.entity_id ?? "") ?? null } : r,
  );
}
