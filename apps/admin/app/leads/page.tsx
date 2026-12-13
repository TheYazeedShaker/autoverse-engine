import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Leads" };

// Leads: the shell and one line until A9 builds the area.
export default async function LeadsPage() {
  const staff = await requireStaff(STAFF_ROUTES.leads);
  return (
    <AdminShell staff={staff} area="leads">
      <ArrivesIn area="leads" />
    </AdminShell>
  );
}
