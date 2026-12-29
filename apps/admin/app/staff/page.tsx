import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { STAFF_ROUTES } from "../../lib/routes";
import { usersCopy } from "./copy";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { RoleAccess } from "./role-access";
import { readRoleMatrix } from "./role-access-data";
import { Users, UsersMessage } from "./users";

export const metadata: Metadata = { title: "Staff" };

// Staff (A7b): the design's "Users", and what each role can see. Behind admin_users: off, the shell
// and its one line, as before. The audit trail (/changes) and the registries (/system) are the same
// step's second PR, each in its own area, because each is open to different roles.
export default async function StaffPage() {
  const staff = await requireStaff(STAFF_ROUTES.staff);
  const enabled = await isFlagEnabled(FLAGS.adminUsers, ADMIN_DISTINCT_ID);
  // Read once: the invite says what a role can do, and the table shows them all.
  const matrix = enabled ? readRoleMatrix(await serverClient(), await requestLogger()) : null;
  return (
    <AdminShell staff={staff} area="staff">
      {matrix ? (
        <>
          <Suspense fallback={<UsersMessage>{usersCopy.loading}</UsersMessage>}>
            <Users staff={staff} matrix={matrix} />
          </Suspense>
          <Suspense>
            <RoleAccess matrix={matrix} />
          </Suspense>
        </>
      ) : (
        <ArrivesIn area="staff" />
      )}
    </AdminShell>
  );
}
