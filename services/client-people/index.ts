// Edge function: client-people (A16). Invites a client's person to the AI Studio, or writes to them
// again. For staff who may change clients (the owner, operations, sales): the database decides.
//
// The logic lives in handler.ts (unit tested in Node); this file reads the env and serves. The
// service-role key is the platform's SUPABASE_SERVICE_ROLE_KEY; it goes only into what sends the email,
// built after the database has said yes. It is never logged and never sent to the client.
import { parseAdminOrigins } from "../shared/admin-cors.ts";
import { logger, requireEnv } from "../shared/log.ts";
import { emails } from "./email.ts";
import { handle } from "./handler.ts";
import { studioRedirect } from "./redirect.ts";

const log = logger("client-people");
const REQUIRED = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_ORIGINS",
  "NGEN_INVITE_REDIRECT",
] as const;

const failed = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

Deno.serve(async (request: Request) => {
  const env = requireEnv((name) => Deno.env.get(name), REQUIRED);
  if (!env.ok) {
    // Names only, never a value.
    log("error", "client_people_misconfigured", { missing: env.missing });
    return failed(503, "Not configured.");
  }
  const origins = parseAdminOrigins(env.values.ADMIN_ORIGINS);
  if (origins.dropped > 0)
    log("warn", "client_people_origins_dropped", { dropped: origins.dropped });
  const redirectTo = studioRedirect(env.values.NGEN_INVITE_REDIRECT);
  if (!redirectTo) {
    log("error", "client_people_misconfigured", { invalid: ["NGEN_INVITE_REDIRECT"] });
    return failed(503, "Not configured.");
  }
  const supabaseUrl = env.values.SUPABASE_URL!;
  const serviceKey = env.values.SUPABASE_SERVICE_ROLE_KEY!;
  try {
    return await handle(request, {
      supabaseUrl,
      anonKey: env.values.SUPABASE_ANON_KEY!,
      allowedOrigins: origins.origins,
      fetch,
      emails: () => emails({ supabaseUrl, serviceKey, fetch, redirectTo }),
      log,
    });
  } catch (error) {
    // The error's name only: a message can quote the request.
    log("error", "client_people_unhandled_error", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return failed(500, "Something went wrong.");
  }
});
