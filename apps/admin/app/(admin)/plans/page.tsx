import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { Plans } from "../../plans/plans";

export const metadata: Metadata = { title: "Plans" };

// Plans (A20, view only), behind admin_plans: off, the shell with its one line, and nothing is read.
export default async function PlansPage() {
  const staff = await requireStaff(STAFF_ROUTES.plans);
  const enabled = await isFlagEnabled(
    FLAGS.adminPlans,
    ADMIN_DISTINCT_ID,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <>
      <AlertBell staff={staff} />
      {enabled ? <Plans staff={staff} /> : <ArrivesIn area="plans" />}
    </>
  );
}
