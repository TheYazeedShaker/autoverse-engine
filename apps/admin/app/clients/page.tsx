import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { STAFF_ROUTES } from "../../lib/routes";

export const metadata: Metadata = { title: "Clients" };

// Clients: the shell and one line until A16 builds the area.
export default async function ClientsPage() {
  const staff = await requireStaff(STAFF_ROUTES.clients);
  return (
    <AdminShell staff={staff} area="clients">
      <ArrivesIn area="clients" />
    </AdminShell>
  );
}
