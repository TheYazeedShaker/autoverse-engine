import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../components/shell/admin-shell";
import { requireStaff } from "../lib/auth/guard";
import { STAFF_ROUTES } from "../lib/routes";

export const metadata: Metadata = { title: "Overview" };

// Overview: the shell and one line until A6 builds the area.
export default async function HomePage() {
  const staff = await requireStaff(STAFF_ROUTES.home);
  return (
    <AdminShell staff={staff} area="overview">
      <ArrivesIn area="overview" />
    </AdminShell>
  );
}
