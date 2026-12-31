import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { z } from "zod";
import type { SupabaseConfig } from "./auth/config";
import type { StaffMember } from "./auth/decide";
import { requestLogger, requireConfig, serverClient } from "./auth/server";
import type { GuardResult } from "./auth/staff";
import { ADMIN_DISTINCT_ID, isFlagEnabled } from "./flags";
import type { Logger } from "./log";
import { withNext } from "./routes";

// What every action of a page does before it changes anything. A server action is a POST anyone can
// send, so it checks everything itself, in this order: the page's flag (the kill path), the full staff
// guard for changing the area, the request's shape. Only then is it sent, with the person's own access
// token. The function it goes to and the database check again: they are what protects the data.
//
// Nothing here logs an input or an answer.

export interface PageAction {
  /** The page's own switch. */
  flag: string;
  /**
   * The full staff guard, called by the action's own file with its own area and "w", so the file shows
   * who may use it (routes.test.ts requires it there).
   */
  guard: (supabase: SupabaseClient, log: Logger) => Promise<GuardResult>;
  /** Where signing in again brings them back to. */
  path: string;
  /** Why nothing was done, in the page's own words. */
  words: Record<"pageOff" | "notAllowed" | "guardFailed" | "invalid" | "signInAgain", string>;
  /** Logs a refusal the guard didn't log itself. */
  onRefused: (log: Logger, reason: "flag_off" | "invalid" | "no_token") => void;
}

export interface Send<T> {
  config: SupabaseConfig;
  /** The one the guard has just verified, only to pass on. */
  token: string;
  /** Who the guard has just let in. */
  staff: StaffMember;
  request: T;
  log: Logger;
}

/** What `send` answers, or refused: then nothing was sent. Signed out, it redirects to sign-in. */
export async function runPageAction<T, R>(
  page: PageAction,
  schema: z.ZodType<T>,
  input: unknown,
  send: (checked: Send<T>) => Promise<R>,
): Promise<R | { kind: "refused"; message: string }> {
  const { words } = page;
  const log = await requestLogger();
  const refused = (message: string) => ({ kind: "refused", message }) as const;
  if (!(await isFlagEnabled(page.flag, ADMIN_DISTINCT_ID))) {
    page.onRefused(log, "flag_off");
    return refused(words.pageOff);
  }

  const supabase = await serverClient();
  const guard = await page.guard(supabase, log);
  switch (guard.kind) {
    case "allow":
      break;
    case "signed_out":
      return redirect(withNext("/sign-in", page.path));
    case "needs_totp":
      return redirect(withNext("/sign-in/verify", page.path));
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${guard.kind}`);
    case "no_access":
      return refused(words.notAllowed);
    case "error":
      return refused(words.guardFailed);
  }

  const request = schema.safeParse(input);
  if (!request.success) {
    page.onRefused(log, "invalid");
    return refused(words.invalid);
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    page.onRefused(log, "no_token");
    return refused(words.signInAgain);
  }
  return send({
    config: requireConfig(),
    token,
    staff: guard.staff,
    request: request.data,
    log,
  });
}
