import type { Metadata } from "next";
import { AuthHeading, AuthLayout } from "../../components/auth-layout";
import { SetPasswordForm } from "../../components/set-password-form";
import { requireStaff } from "../../lib/auth/guard";
import { setPasswordCopy } from "../../lib/copy";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: setPasswordCopy.title };

// Choose a password: after an invite or a "forgot password" link, or any time from the home page.
// Any active staff member at aal2 (no area: it is about the person themself).
export default async function SetPasswordPage() {
  await requireStaff(STAFF_ROUTES.setPassword);
  return (
    <AuthLayout>
      <AuthHeading title={setPasswordCopy.title} subtitle={setPasswordCopy.subtitle} />
      <SetPasswordForm />
    </AuthLayout>
  );
}
