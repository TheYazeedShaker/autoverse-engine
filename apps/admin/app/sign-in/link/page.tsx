import type { Metadata } from "next";
import { AuthHeading, AuthLayout } from "../../../components/auth-layout";
import { EmailLinkForm } from "../../../components/email-link-form";
import { requireConfig } from "../../../lib/auth/server";
import { linkCopy, signInCopy } from "../../../lib/copy";
import { safeNext } from "../../../lib/routes";

export const metadata: Metadata = { title: linkCopy.title };

export default async function EmailLinkPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const next = safeNext((await searchParams).next);
  return (
    <AuthLayout>
      <AuthHeading title={linkCopy.title} subtitle={linkCopy.subtitle} />
      <EmailLinkForm
        config={requireConfig()}
        next={next}
        kind="sign_in"
        copy={linkCopy}
        unavailable={signInCopy.unavailable}
      />
    </AuthLayout>
  );
}
