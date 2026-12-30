import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { z } from "zod";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { readCommercial } from "../../lib/commercial/read";
import type { Logger } from "../../lib/log";
import type { ClientLimit } from "./limits";

// What each client uses against its plan, and which clients let our staff into their N-Gen
// (20261231210000_view_reads.sql). Each is one read for every client, made once a request however many
// parts of a page ask.

const n = z.number().nonnegative();
const Limits = z.array(
  z.object({
    org_id: z.string(),
    feature_key: z.enum(["configurator.cars_max", "studio.seats"]),
    used: n,
    allowed: n,
  }),
) satisfies z.ZodType<ClientLimit[]>;

const Support = z
  .array(
    z.object({
      org_id: z.string(),
      until: z.string().refine((at) => !Number.isNaN(Date.parse(at))),
    }),
  )
  .nullable();

const readLimits = (supabase: SupabaseClient, log: Logger) =>
  readCommercial(
    "admin_client_limits",
    Limits,
    log,
    async (deadline) =>
      await supabase.rpc("admin_client_limits").retry(false).abortSignal(deadline),
  );
const readSupport = (supabase: SupabaseClient, log: Logger) =>
  readCommercial(
    "admin_client_support_access",
    Support,
    log,
    async (deadline) =>
      await supabase.rpc("admin_client_support_access").retry(false).abortSignal(deadline),
  );

export const requestLimits = cache(async () =>
  readLimits(await serverClient(), await requestLogger()),
);
/** null inside: N-Gen isn't set up in this database. */
export const requestSupport = cache(async () =>
  readSupport(await serverClient(), await requestLogger()),
);
