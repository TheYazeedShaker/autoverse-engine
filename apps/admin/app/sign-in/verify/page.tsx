import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthHeading, AuthLayout } from "../../../components/auth-layout";
import { TotpForm } from "../../../components/totp-form";
import { errorCode } from "../../../lib/auth/errors";
import { StaffGuardError } from "../../../lib/auth/guard";
import { requestLogger, requireConfig, serverClient } from "../../../lib/auth/server";
import { evaluateForTotp } from "../../../lib/auth/staff";
import { totpCopy } from "../../../lib/copy";
import { safeNext, withNext } from "../../../lib/routes";

export const metadata: Metadata = { title: totpCopy.title };

// The TOTP step. Reached with a session below aal2 (after a password, an emailed link or Google).
// It first checks the person is active staff, from their own profile: anyone else is signed out
// before being asked for a code or to set up a factor on their account. Already at aal2, it sends
// them on. That check spares non-staff a pointless step; it isn't what keeps them out (the browser
// can reach Auth's enrolment directly). What keeps them out is the guard on every page: a session
// at aal2 without an active staff profile opens nothing.
export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const next = safeNext((await searchParams).next);
  const supabase = await serverClient();
  const log = await requestLogger();
  const result = await evaluateForTotp(supabase, log);
  switch (result.kind) {
    case "signed_out":
      return redirect(withNext("/sign-in", next));
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${result.kind}`);
    case "error":
      throw new StaffGuardError(result.reason);
    case "allow":
      return redirect(next);
    case "no_access":
    case "needs_totp":
      break;
  }

  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    log("error", "staff_guard_refused", { reason: "factors_unreachable", code: errorCode(error) });
    throw new StaffGuardError("factors_unreachable");
  }
  const factor = data.totp[0] ?? null;
  return (
    <AuthLayout>
      <AuthHeading
        title={factor ? totpCopy.title : totpCopy.enrolTitle}
        subtitle={factor ? totpCopy.subtitle : totpCopy.enrolSubtitle}
      />
      <TotpForm config={requireConfig()} factorId={factor?.id ?? null} next={next} />
      <form action="/sign-out" method="post">
        <button type="submit" className="admin-link text-sm">
          {totpCopy.signOut}
        </button>
      </form>
    </AuthLayout>
  );
}
