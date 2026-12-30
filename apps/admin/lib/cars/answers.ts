import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { AUTH_TIMEOUT_MS } from "../auth/config";

// The two questions most pages ask about the cars: which there are, and where each one's configurator is.
// Asked once for each request, however many parts of the page read the answer in their own way.

export const askCars = cache(
  async (supabase: SupabaseClient) =>
    await supabase
      .rpc("admin_catalogue_cars")
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
);

export const askLinks = cache(
  async (supabase: SupabaseClient) =>
    await supabase
      .rpc("admin_catalogue_links")
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
);

/** The configurators whose newest picture check failed: the Catalogue and what is wrong now both ask. */
export const askFailing = cache(
  async (supabase: SupabaseClient) =>
    await supabase
      .rpc("admin_ops_failing_streaks", { p_min_fails: 1 })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
);
