import type { Metadata } from "next";
import { StatusScreen } from "../../components/status-screen";
import { statusCopy } from "../../lib/copy";

const copy = statusCopy.linkExpired;
export const metadata: Metadata = { title: copy.title };

// An emailed link that expired, was used already, or was opened in another browser (/auth/callback).
export default function LinkExpiredPage() {
  return <StatusScreen sentence={copy.sentence} actionLabel={copy.action} href={copy.href} />;
}
