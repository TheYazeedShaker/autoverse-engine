import type { Metadata } from "next";
import { AuthHeading, AuthLayout } from "../../../components/auth-layout";
import { EmailLinkForm } from "../../../components/email-link-form";
import { requireConfig } from "../../../lib/auth/server";
import { forgotCopy, signInCopy } from "../../../lib/copy";

export const metadata: Metadata = { title: forgotCopy.title };
// The Supabase settings are read per request, never at build.
export const dynamic = "force-dynamic";

// The link leads to /auth/callback, then the TOTP step, then /set-password: a new password is set
// only at aal2.
export default function ForgotPasswordPage() {
  return (
    <AuthLayout>
      <AuthHeading title={forgotCopy.title} subtitle={forgotCopy.subtitle} />
      <EmailLinkForm
        config={requireConfig()}
        next="/set-password"
        kind="recovery"
        copy={forgotCopy}
        unavailable={signInCopy.unavailable}
      />
    </AuthLayout>
  );
}
