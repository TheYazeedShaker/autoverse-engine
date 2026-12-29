import { Button } from "@autoverse/ui";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AuthHeading, AuthLayout } from "../../components/auth-layout";
import { DropAddressExtras } from "../../components/drop-address-extras";
import { welcomeCopy as copy } from "../../lib/copy";
import { CSP_HEADER, nonceFrom } from "../../lib/csp";
import { STAFF_ROUTES, withNext } from "../../lib/routes";

export const metadata: Metadata = { title: copy.title };

// Where a new staff member's invite lands (staff-admin's STAFF_INVITE_REDIRECT). Auth can't tie an
// invite to a browser (no PKCE: the owner sends it, someone else opens it), so it puts a session, or an
// error, after the # in the address. The admin never makes a session from anything in an address: a
// link made for someone else's account could sign this browser into it. So this page drops all of that
// without reading it, and offers the way in every staff member has: a link asked for, and opened, in
// this browser. It leads to the two-step set-up, then to choosing a password. The page is the same
// for everyone, and says nothing about whose invite it was or whether it had expired.
export default async function WelcomePage() {
  const nonce = nonceFrom((await headers()).get(CSP_HEADER));
  return (
    <AuthLayout>
      <DropAddressExtras nonce={nonce} />
      <AuthHeading title={copy.title} subtitle={copy.subtitle} />
      <ol className="flex list-decimal flex-col gap-2 ps-5 text-base">
        {copy.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <Button asChild className="min-h-11">
        <Link href={withNext("/sign-in/link", STAFF_ROUTES.setPassword.path)} prefetch={false}>
          {copy.action}
        </Link>
      </Button>
      <p className="admin-muted text-sm">{copy.help}</p>
    </AuthLayout>
  );
}
