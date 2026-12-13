import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Staff" };

// Staff: the shell and one line until A7b builds the area.
export default async function StaffPage() {
  const staff = await requireStaff(STAFF_ROUTES.staff);
  return (
    <AdminShell staff={staff} area="staff">
      <ArrivesIn area="staff" />
    </AdminShell>
  );
}
