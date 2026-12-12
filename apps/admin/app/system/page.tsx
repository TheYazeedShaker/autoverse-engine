import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "System" };

// System: the shell and one line until A7b builds the area.
// Viewers, sales, finance, artists, advisors, marketing and HR are refused: the E2E's refused area.
export default async function SystemPage() {
  const staff = await requireStaff(STAFF_ROUTES.system);
  return (
    <AdminShell staff={staff} area="system">
      <ArrivesIn area="system" />
    </AdminShell>
  );
}
