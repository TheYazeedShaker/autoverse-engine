import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminShell, ArrivesIn } from "../../components/shell/admin-shell";
import { requireStaff } from "../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { TRACE_HEADER } from "../../lib/log";
import { STAFF_ROUTES } from "../../lib/routes";
import { Finance } from "./finance";
import { parseFinanceQuery, type SearchParams } from "./query";

export const metadata: Metadata = { title: "Finance" };

// Finance (A22, view only), behind admin_finance: off, the shell with its one line, and nothing is read.
export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.finance);
  const enabled = await isFlagEnabled(
    FLAGS.adminFinance,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  return (
    <AdminShell staff={staff} area="finance">
      {enabled ? (
        <Finance query={parseFinanceQuery(await searchParams)} staff={staff} />
      ) : (
        <ArrivesIn area="finance" />
      )}
    </AdminShell>
  );
}
