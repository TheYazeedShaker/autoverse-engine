import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Finance" };

// Finance: the shell and one line until A22 builds the area.
export default async function FinancePage() {
  const staff = await requireStaff(STAFF_ROUTES.finance);
  return (
    <AdminShell staff={staff} area="finance">
      <ArrivesIn area="finance" />
    </AdminShell>
  );
}
