import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Protection" };

// Protection: the shell and one line until A19 builds the area.
export default async function ProtectionPage() {
  const staff = await requireStaff(STAFF_ROUTES.protection);
  return (
    <AdminShell staff={staff} area="protection">
      <ArrivesIn area="protection" />
    </AdminShell>
  );
}
