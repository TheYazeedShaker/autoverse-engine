import type { Metadata } from "next";
import { StatusScreen } from "../../components/status-screen";
import { statusCopy } from "../../lib/copy";

const copy = statusCopy.wentWrong;
export const metadata: Metadata = { title: copy.title };

// Where a route handler sends someone when Auth or the admin's settings fail. Pages that fail show
// the same sentence through the error boundary (app/error.tsx).
export default function WentWrongPage() {
  return <StatusScreen sentence={copy.sentence} actionLabel={copy.action} href={copy.href} />;
}
