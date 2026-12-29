// The real WorkerStore, over supabase-js with the service role. The service role belongs here: the
// worker is a server-side job, never reachable by an anonymous caller (production plan §3.1).
import type { SupabaseClient } from "@supabase/supabase-js";
import { EVENTS_UPSERT_OPTIONS, MAX_ATTEMPTS } from "../ingest-event/ingest.ts";
import type { CatalogueNow } from "./catalogue.ts";
import type { ClaimedJob, DeadLetter, DeadLetterQueue, LeadRouting, WorkerStore } from "./store.ts";

const DLQ_TABLE = { event: "event_dlq", lead: "lead_dlq" } as const;

/** Every database call is bounded (CLAUDE.md: every external call has a timeout). */
const DB_TIMEOUT_MS = 10_000;
const bounded = () => AbortSignal.timeout(DB_TIMEOUT_MS);

/** Throw on a PostgREST error, naming the operation but never echoing row data. */
function check<T>(
  operation: string,
  result: { data: T; error: { code?: string; message: string } | null },
): T {
  if (result.error) {
    throw new Error(`${operation} failed: ${result.error.code ?? result.error.message}`);
  }
  return result.data;
}

export function supabaseStore(client: SupabaseClient): WorkerStore {
  return {
    async enqueueDlqSweeps() {
      return check(
        "enqueue_dlq_sweeps",
        await client.rpc("enqueue_dlq_sweeps").abortSignal(bounded()),
      ) as number;
    },

    async claimJobs(batchSize, leaseSeconds) {
      const rows = check(
        "claim_jobs",
        await client
          .rpc("claim_jobs", { batch_size: batchSize, lease_seconds: leaseSeconds })
          .abortSignal(bounded()),
      );
      return (rows ?? []) as ClaimedJob[];
    },

    async completeJob(job, succeeded, error) {
      check(
        "complete_job",
        await client
          .rpc("complete_job", {
            job_id: job.id,
            token: job.lease_token,
            succeeded,
            error_text: error ?? null,
          })
          .abortSignal(bounded()),
      );
    },

    async pendingDeadLetters(queue: DeadLetterQueue, limit: number) {
      const rows = check(
        `read ${DLQ_TABLE[queue]}`,
        await client
          .from(DLQ_TABLE[queue])
          .select("id, source_payload, attempts")
          .is("resolved_at", null)
          .lt("attempts", MAX_ATTEMPTS)
          .order("created_at")
          .limit(limit)
          .abortSignal(bounded()),
      );
      return (rows ?? []) as DeadLetter[];
    },

    async resolveDeadLetter(queue, id) {
      const at = new Date().toISOString();
      check(
        `resolve ${DLQ_TABLE[queue]}`,
        await client
          .from(DLQ_TABLE[queue])
          .update({ resolved_at: at, last_attempted_at: at })
          .eq("id", id)
          .abortSignal(bounded()),
      );
    },

    async recordDeadLetterFailure(queue, id, attempts, error) {
      check(
        `record ${DLQ_TABLE[queue]} failure`,
        await client
          .from(DLQ_TABLE[queue])
          .update({
            attempts,
            last_error: error,
            last_attempted_at: new Date().toISOString(),
          })
          .eq("id", id)
          .abortSignal(bounded()),
      );
    },

    async storeEvent(event) {
      // ON CONFLICT (id) DO NOTHING: the same options ingest-event uses (see its upsert.test.ts).
      check(
        "store event",
        await client.from("events").upsert(event, EVENTS_UPSERT_OPTIONS).abortSignal(bounded()),
      );
    },

    async captureLead(lead) {
      return check(
        "capture_lead",
        await client.rpc("capture_lead", { payload: lead }).abortSignal(bounded()),
      ) as string;
    },

    async leadRouting(leadId) {
      const routing = check(
        "lead_routing",
        await client.rpc("lead_routing", { p_lead_id: leadId }).abortSignal(bounded()),
      );
      return (routing ?? null) as LeadRouting | null;
    },

    async reconciliationReport() {
      return check(
        "reconciliation_report",
        await client.rpc("reconciliation_report").abortSignal(bounded()),
      ) as Record<string, number>;
    },

    async catalogueSnapshot() {
      return check(
        "catalogue_import_snapshot",
        await client.rpc("catalogue_import_snapshot").abortSignal(bounded()),
      ) as CatalogueNow;
    },

    async storeCatalogueCheck(id, result) {
      return check(
        "catalogue_import_store",
        await client
          .rpc("catalogue_import_store", { p_id: id, p_result: result })
          .abortSignal(bounded()),
      ) as string;
    },
  };
}
