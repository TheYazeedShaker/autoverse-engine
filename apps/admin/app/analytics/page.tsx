import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Analytics" };

// Analytics: the shell and one line until A19b builds the area.
export default async function AnalyticsPage() {
  const staff = await requireStaff(STAFF_ROUTES.analytics);
  return (
    <AdminShell staff={staff} area="analytics">
      <ArrivesIn area="analytics" />
    </AdminShell>
  );
}
