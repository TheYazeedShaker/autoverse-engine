// Edge function: admin-mutate (A4b; D8 pattern C, ADR 0032 item 13).
//
// The admin's typed write layer in front of the staff RPCs: Zod for clear messages, batching, the
// trace id, a light attempt limit. It is NOT the boundary: each RPC checks aal2, the role, the area,
// its arguments and the per-user write limit itself, so a staff token that calls an RPC directly
// gets the same checks.
//
// It calls PostgREST under the caller's own JWT with the publishable (anon) key. It never reads,
// holds or sends the service-role key. The logic lives in mutate.ts (unit tested in Node); this
// file reads the env and serves.
import { parseAdminOrigins } from "../shared/admin-cors.ts";
import { logger, requireEnv } from "../shared/log.ts";
import { attemptLimiter } from "./limit.ts";
import { handle } from "./mutate.ts";

const log = logger("admin-mutate");
const REQUIRED = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "ADMIN_ORIGINS"] as const;
// One per instance: the light attempt limit lives as long as the instance does (limit.ts).
const limiter = attemptLimiter();

Deno.serve(async (request: Request) => {
  const env = requireEnv((name) => Deno.env.get(name), REQUIRED);
  if (!env.ok) {
    log("error", "admin_mutate_misconfigured", { missing: env.missing });
    return new Response(JSON.stringify({ error: "Not configured." }), {
      status: 503,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  const origins = parseAdminOrigins(env.values.ADMIN_ORIGINS);
  if (origins.dropped > 0) {
    log("warn", "admin_mutate_origins_dropped", { dropped: origins.dropped });
  }
  try {
    return await handle(request, {
      supabaseUrl: env.values.SUPABASE_URL!,
      anonKey: env.values.SUPABASE_ANON_KEY!,
      allowedOrigins: origins.origins,
      fetch,
      log,
      limiter,
    });
  } catch (error) {
    // Nothing in handle() should throw. The error's name only: a message can quote the request.
    log("error", "admin_mutate_unhandled_error", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return new Response(JSON.stringify({ error: "Something went wrong." }), {
      status: 500,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
});
