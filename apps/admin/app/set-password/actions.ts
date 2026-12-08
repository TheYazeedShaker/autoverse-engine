"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { classifyAuthError, errorCode } from "../../lib/auth/errors";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { evaluateStaff } from "../../lib/auth/staff";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, setPasswordCopy as copy } from "../../lib/copy";
import { STAFF_ROUTES, withNext } from "../../lib/routes";

// The form, as it arrives: two text fields. Anything else (a file, a missing field) is refused.
const SetPasswordForm = z.object({ password: z.string(), confirm: z.string() });

export interface SetPasswordState {
  error: string | null;
  saved: boolean;
}

// A server action is a POST anyone can send, so it runs the full guard itself: active staff at
// aal2, the same as the page. Then Auth sets the password on the person's own account (their
// session; never another's).
export async function setPassword(
  _previous: SetPasswordState,
  form: FormData,
): Promise<SetPasswordState> {
  const log = await requestLogger();
  const supabase = await serverClient();
  const route = STAFF_ROUTES.setPassword;
  const guard = await evaluateStaff(supabase, route.area, route.access, log);
  switch (guard.kind) {
    case "allow":
      break;
    case "signed_out":
      return redirect(withNext("/sign-in", route.path));
    case "needs_totp":
      return redirect(withNext("/sign-in/verify", route.path));
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${guard.kind}`);
    case "no_access":
    case "error":
      return { error: copy.failed, saved: false };
  }

  const parsed = SetPasswordForm.safeParse({
    password: form.get("password"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success) {
    log("warn", "password_form_invalid");
    return { error: copy.failed, saved: false };
  }
  const { password, confirm } = parsed.data;
  if (password.length < MIN_PASSWORD_LENGTH) return { error: copy.tooShort, saved: false };
  if (password.length > MAX_PASSWORD_LENGTH) return { error: copy.tooLong, saved: false };
  if (password !== confirm) return { error: copy.mismatch, saved: false };

  const { error } = await supabase.auth.updateUser({ password });
  if (!error) {
    log("info", "password_set");
    return { error: null, saved: true };
  }
  const code = errorCode(error);
  log("warn", "password_set_failed", { code });
  if (classifyAuthError(error) === "rate_limited") redirect("/too-many-attempts");
  if (code === "weak_password") return { error: copy.weak, saved: false };
  if (code === "same_password") return { error: copy.same, saved: false };
  return { error: copy.failed, saved: false };
}
