// Edge function: staff-admin (A7a; ADR 0032 items 3 and 14). Superadmin only: invite, resend,
// switch off (which also signs the person out everywhere), switch on, TOTP reset, change a role.
//
// The logic lives in handler.ts (unit tested in Node); this file reads the env and serves. The
// service-role key is read here, from the platform's SUPABASE_SERVICE_ROLE_KEY, and goes only into
// the Auth admin client, which handle() builds after the database has confirmed the caller is an
// active superadmin at aal2. It is never logged and never sent to the client.
import { parseAdminOrigins } from "../shared/admin-cors.ts";
import { logger, requireEnv } from "../shared/log.ts";
import { authAdmin } from "./auth-admin.ts";
import { handle } from "./handler.ts";
import { inviteRedirectFor } from "./redirect.ts";

const log = logger("staff-admin");
const REQUIRED = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_ORIGINS",
  "STAFF_INVITE_REDIRECT",
] as const;

const notConfigured = () =>
  new Response(JSON.stringify({ error: "Not configured." }), {
    status: 503,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

Deno.serve(async (request: Request) => {
  const env = requireEnv((name) => Deno.env.get(name), REQUIRED);
  if (!env.ok) {
    // Names only, never a value.
    log("error", "staff_admin_misconfigured", { missing: env.missing });
    return notConfigured();
  }
  const origins = parseAdminOrigins(env.values.ADMIN_ORIGINS);
  if (origins.dropped > 0) log("warn", "staff_admin_origins_dropped", { dropped: origins.dropped });
  const inviteRedirect = inviteRedirectFor(env.values.STAFF_INVITE_REDIRECT, origins.origins);
  if (!inviteRedirect) {
    log("error", "staff_admin_misconfigured", { invalid: ["STAFF_INVITE_REDIRECT"] });
    return notConfigured();
  }
  const supabaseUrl = env.values.SUPABASE_URL!;
  const serviceKey = env.values.SUPABASE_SERVICE_ROLE_KEY!;
  try {
    return await handle(request, {
      supabaseUrl,
      anonKey: env.values.SUPABASE_ANON_KEY!,
      allowedOrigins: origins.origins,
      inviteRedirect,
      fetch,
      authAdmin: () => authAdmin({ supabaseUrl, serviceKey, fetch }),
      log,
    });
  } catch (error) {
    // The error's name only: a message can quote the request.
    log("error", "staff_admin_unhandled_error", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return new Response(JSON.stringify({ error: "Something went wrong." }), {
      status: 500,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
});
