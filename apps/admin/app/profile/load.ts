import "server-only";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import { requestLogger, serverClient } from "../../lib/auth/server";

// The signed-in person's own profile (20261231410000_staff_names.sql), read as themself.

const Own = z.object({
  name: z.string().nullable(),
  suggested_name: z.string().nullable(),
  email: z.string().nullable(),
  last_sign_in_at: z.string().nullable(),
});
export type OwnProfile = z.output<typeof Own>;

/** missing: a database without the function yet, so a name can't be saved either. */
export async function readOwnProfile(): Promise<
  { kind: "ok"; own: OwnProfile } | { kind: "missing" | "failed" }
> {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const { data, error } = await supabase
    .rpc("admin_own_profile")
    .retry(false)
    .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
  if (error?.code === "PGRST202") return { kind: "missing" };
  const read = error ? null : Own.safeParse(data);
  if (read?.success) return { kind: "ok", own: read.data };
  log("error", "own_profile_failed", { reason: error ? error.code || "unreachable" : "shape" });
  return { kind: "failed" };
}
