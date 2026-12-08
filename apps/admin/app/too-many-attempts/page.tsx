import type { Metadata } from "next";
import { StatusScreen } from "../../components/status-screen";
import { statusCopy } from "../../lib/copy";

const copy = statusCopy.tooManyAttempts;
export const metadata: Metadata = { title: copy.title };

// Supabase Auth's rate limits answered 429 (sign-in, a link, a code).
export default function TooManyAttemptsPage() {
  return <StatusScreen sentence={copy.sentence} actionLabel={copy.action} href={copy.href} />;
}
