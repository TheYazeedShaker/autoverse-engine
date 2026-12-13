import type { Metadata } from "next";
import { AuthHeading, AuthLayout } from "../../components/auth-layout";
import { SignInForm } from "../../components/sign-in-form";
import { googleSignInEnabled } from "../../lib/auth/google";
import { requireConfig } from "../../lib/auth/server";
import { signInCopy } from "../../lib/copy";
import { safeNext } from "../../lib/routes";

export const metadata: Metadata = { title: signInCopy.title };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const next = safeNext((await searchParams).next);
  return (
    <AuthLayout>
      <AuthHeading title={signInCopy.title} subtitle={signInCopy.subtitle} />
      <SignInForm config={requireConfig()} next={next} google={googleSignInEnabled()} />
    </AuthLayout>
  );
}
