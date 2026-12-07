import type { Metadata } from "next";
import { StatusScreen } from "../../components/status-screen";
import { statusCopy } from "../../lib/copy";

const copy = statusCopy.noAccess;
export const metadata: Metadata = { title: copy.title };

// Shown when the role x area table refuses a staff member's role the page's area (requireStaff).
export default function NoAccessPage() {
  return <StatusScreen sentence={copy.sentence} actionLabel={copy.action} href={copy.href} />;
}
