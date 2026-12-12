import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Where it's shown" };

// Where it's shown: the shell and one line until A17 builds the area.
export default async function DistributionPage() {
  const staff = await requireStaff(STAFF_ROUTES.distribution);
  return (
    <AdminShell staff={staff} area="distribution">
      <ArrivesIn area="distribution" />
    </AdminShell>
  );
}
