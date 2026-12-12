import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Catalogue" };

// Catalogue: the shell and one line until A12 builds the area.
export default async function CataloguePage() {
  const staff = await requireStaff(STAFF_ROUTES.catalogue);
  return (
    <AdminShell staff={staff} area="catalogue">
      <ArrivesIn area="catalogue" />
    </AdminShell>
  );
}
