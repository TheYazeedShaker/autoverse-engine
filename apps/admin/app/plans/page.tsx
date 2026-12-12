import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Plans" };

// Plans: the shell and one line until A20 builds the area.
export default async function PlansPage() {
  const staff = await requireStaff(STAFF_ROUTES.plans);
  return (
    <AdminShell staff={staff} area="plans">
      <ArrivesIn area="plans" />
    </AdminShell>
  );
}
