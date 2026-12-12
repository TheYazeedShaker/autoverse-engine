import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Prices" };

// Prices: the shell and one line until A20 builds the area.
export default async function PricesPage() {
  const staff = await requireStaff(STAFF_ROUTES.prices);
  return (
    <AdminShell staff={staff} area="prices">
      <ArrivesIn area="prices" />
    </AdminShell>
  );
}
