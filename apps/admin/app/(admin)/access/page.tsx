import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { STAFF_ROUTES } from "../../../lib/routes";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { RoleAccess } from "../../staff/role-access";
import { readRoleMatrix } from "../../staff/role-access-data";

export const metadata: Metadata = { title: "Access" };

// Access (A7b): what each role can see, read only. Behind admin_users with the Users page.
export default async function AccessPage() {
  const staff = await requireStaff(STAFF_ROUTES.access);
  const enabled = await isFlagEnabled(FLAGS.adminUsers, ADMIN_DISTINCT_ID);
  return (
    <>
      <AlertBell staff={staff} />
      {enabled ? (
        <Suspense>
          <RoleAccess matrix={readRoleMatrix(await serverClient(), await requestLogger())} />
        </Suspense>
      ) : (
        <ArrivesIn area="access" />
      )}
    </>
  );
}
