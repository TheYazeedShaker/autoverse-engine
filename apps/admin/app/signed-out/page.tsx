import type { Metadata } from "next";
import { StatusScreen } from "../../components/status-screen";
import { statusCopy } from "../../lib/copy";

export const metadata: Metadata = { title: statusCopy.signedOut.title };

// After signing out, and after the guard signed someone out (/auth/end): the reason picks the
// sentence. Only these three values mean anything; any other reads as a plain sign-out.
function copyFor(reason: unknown) {
  if (reason === "inactive") return statusCopy.inactive;
  if (reason === "not_staff") return statusCopy.notStaff;
  return statusCopy.signedOut;
}

export default async function SignedOutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const copy = copyFor((await searchParams).reason);
  return <StatusScreen sentence={copy.sentence} actionLabel={copy.action} href={copy.href} />;
}
