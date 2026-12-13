import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Brochures" };

// Brochures: the shell and one line until A26 builds the area.
export default async function BrochuresPage() {
  const staff = await requireStaff(STAFF_ROUTES.brochures);
  return (
    <AdminShell staff={staff} area="brochures">
      <ArrivesIn area="brochures" />
    </AdminShell>
  );
}
