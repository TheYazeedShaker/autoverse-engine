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
import { InvoiceFormPage } from "../../finance/invoices/form-page";
import { NEW, parseFinanceQuery, type SearchParams } from "../../finance/query";

// A send waits for the database, the email and its answer.
export const maxDuration = 60;

export const metadata: Metadata = { title: "Finance" };

// Finance (A22), view only but for typed costs and rates with admin_finance_edit, and invoices and payments with
// admin_invoices_edit. With admin_finance_usd its totals are in dollars. Behind admin_finance: off, the shell with its one line, and nothing is read.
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
  const invoices = enabled && (await isFlagEnabled(FLAGS.adminInvoicesEdit, ADMIN_DISTINCT_ID));
  const one = query.invoice === NEW ? null : query.invoice;
  return (
    <>
      <AlertBell staff={staff} />
      {invoices && query.invoice && (!one || query.change) ? (
        <InvoiceFormPage id={one} />
      ) : enabled && one ? (
        <Invoice id={one} staff={staff} changes={invoices} />
      ) : enabled ? (
        <Finance
          query={query}
          staff={staff}
          invoices={invoices}
          changes={await isFlagEnabled(FLAGS.adminFinanceEdit, ADMIN_DISTINCT_ID)}
          usd={await isFlagEnabled(FLAGS.adminFinanceUsd, ADMIN_DISTINCT_ID)}
        />
      ) : (
        <ArrivesIn area="finance" />
      )}
    </>
  );
}
