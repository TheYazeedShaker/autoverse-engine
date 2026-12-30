import type { Metadata } from "next";
import { headers } from "next/headers";
import { AlertBell } from "../../../components/shell/alert-bell";
import { ArrivesIn } from "../../../components/shell/arrives-in";
import { requireStaff } from "../../../lib/auth/guard";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { TRACE_HEADER } from "../../../lib/log";
import { STAFF_ROUTES } from "../../../lib/routes";
import { Finance } from "../../finance/finance";
import { Invoice } from "../../finance/invoice";
import { parseFinanceQuery, type SearchParams } from "../../finance/query";

export const metadata: Metadata = { title: "Finance" };

// Finance (A22), view only but for typed costs and rates with admin_finance_edit. Behind admin_finance: off, the shell with its one line, and nothing is read.
export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const staff = await requireStaff(STAFF_ROUTES.finance);
  const enabled = await isFlagEnabled(
    FLAGS.adminFinance,
    ADMIN_DISTINCT_ID,
    (await headers()).get(TRACE_HEADER) ?? undefined,
  );
  const query = parseFinanceQuery(await searchParams);
  return (
    <>
      <AlertBell staff={staff} />
      {enabled && query.invoice ? (
        <Invoice id={query.invoice} staff={staff} />
      ) : enabled ? (
        <Finance
          query={query}
          staff={staff}
          changes={await isFlagEnabled(FLAGS.adminFinanceEdit, ADMIN_DISTINCT_ID)}
        />
      ) : (
        <ArrivesIn area="finance" />
      )}
    </>
  );
}
