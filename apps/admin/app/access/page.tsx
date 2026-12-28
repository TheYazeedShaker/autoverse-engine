import type { Metadata } from "next";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { STAFF_ROUTES } from "../../lib/routes";
import { RoleAccess } from "../staff/role-access";

export const metadata: Metadata = { title: "Access" };

// Access (A7b): what each role can see, read only. Behind admin_users with the Users page.
export default async function AccessPage() {
  const staff = await requireStaff(STAFF_ROUTES.access);
  const enabled = await isFlagEnabled(FLAGS.adminUsers, ADMIN_DISTINCT_ID);
  return (
    <AdminShell staff={staff} area="access">
      {enabled ? <RoleAccess /> : <ArrivesIn area="access" />}
    </AdminShell>
  );
}
