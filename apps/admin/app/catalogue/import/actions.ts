"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { callAdminMutate } from "../../../lib/admin-mutate";
import { requestLogger, requireConfig, serverClient } from "../../../lib/auth/server";
import { evaluateStaff } from "../../../lib/auth/staff";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { STAFF_ROUTES, withNext } from "../../../lib/routes";
import { importFailures as copy } from "./copy";

// The owner's two actions. A server action is a POST anyone can send, so each checks everything itself:
// both flags, the staff guard for changing the catalogue, that the person is an owner, the request's
// shape. Then admin-mutate runs it with the person's own token, and the database checks again: it is
// what protects the cars.

export type ImportResult = { ok: true } | { ok: false; message: string; unconfirmed: boolean };

const Approve = z.strictObject({ id: z.guid(), plan_name: z.string().regex(/^[0-9a-f]{12}$/) });

export async function checkCars(): Promise<ImportResult> {
  return run("check_catalogue_import", z.strictObject({}), {});
}

export async function approveImport(id: string, planName: string): Promise<ImportResult> {
  return run("approve_catalogue_import", Approve, { id, plan_name: planName });
}

async function run(
  action: string,
  schema: z.ZodType<Record<string, unknown>>,
  input: unknown,
): Promise<ImportResult> {
  const log = await requestLogger();
  const refuse = (reason: string, message: string): ImportResult => {
    log("warn", "catalogue_import_refused", { action, reason });
    return { ok: false, message, unconfirmed: false };
  };
  const flags = await Promise.all(
    [FLAGS.adminCars, FLAGS.adminCarsImport].map((f) => isFlagEnabled(f, ADMIN_DISTINCT_ID)),
  );
  if (flags.includes(false)) return refuse("flag_off", copy.pageOff);

  const supabase = await serverClient();
  const guard = await evaluateStaff(supabase, "catalogue", "w", log);
  const path = STAFF_ROUTES.catalogue.path;
  switch (guard.kind) {
    case "allow":
      if (guard.staff.role !== "superadmin") return refuse("not_owner", copy.notAllowed);
      break;
    case "signed_out":
      return redirect(withNext("/sign-in", path));
    case "needs_totp":
      return redirect(withNext("/sign-in/verify", path));
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${guard.kind}`);
    case "no_access":
      return refuse("no_access", copy.notAllowed);
    case "error":
      return refuse("guard_failed", copy.guardFailed);
  }
  const request = schema.safeParse(input);
  if (!request.success) return refuse("invalid", copy.invalid);

  // The token the guard has just verified, only to pass on: the database verifies it again.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return refuse("no_token", copy.signInAgain);
  const result = await callAdminMutate(requireConfig(), token, action, request.data, log);
  revalidatePath(path);
  switch (result.kind) {
    case "done":
      return { ok: true };
    case "refused":
      return { ok: false, message: result.message, unconfirmed: false };
    case "not_ready":
      return { ok: false, message: copy.notReady, unconfirmed: false };
    case "signed_out":
      return { ok: false, message: copy.signInAgain, unconfirmed: false };
    case "not_allowed":
      return { ok: false, message: copy.notAllowed, unconfirmed: false };
    case "unconfirmed":
      return { ok: false, message: copy.unconfirmed, unconfirmed: true };
  }
}
