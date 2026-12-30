import { Suspense } from "react";
import { Failure } from "../../../components/read-failure";
import Link from "../../../components/link";
import { AreaSkeleton } from "../../../components/shell/area-skeleton";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { RECORD } from "../../../lib/shell/shapes";
import { financeCopy } from "../copy";
import { invoiceHref, NEW } from "../query";
import { readInvoiceForm, readInvoiceToEdit } from "../read";
import { invoicesCopy } from "./copy";
import { InvoiceForm } from "./invoice-form";
import { addDays } from "./limits";
import { changeStart, newStart } from "./view";

// The page of a new invoice, or of a draft that is changed. Only for who may change finance: the database's own
// refusal is said as one.

const copy = invoicesCopy.form;

/** id: null for a new one. */
export const InvoiceFormPage = ({ id }: { id: string | null }) => (
  <Suspense
    key={id ?? "new"}
    fallback={<AreaSkeleton area="finance" label={copy.loading} parts={RECORD} />}
  >
    <Loaded id={id} />
  </Suspense>
);

async function Loaded({ id }: { id: string | null }) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [form, invoice] = await Promise.all([
    readInvoiceForm(supabase, log),
    id ? readInvoiceToEdit(supabase, id, log) : null,
  ]);
  const failed =
    form.kind !== "ok" ? form.kind : invoice && invoice.kind !== "ok" ? invoice.kind : null;
  if (failed)
    return (
      <Failure
        kind={failed}
        words={{ ...financeCopy.invoice.failures, refused: copy.refused, failed: copy.failed }}
        retry={id ? `${invoiceHref(id)}&change=1` : invoiceHref(NEW)}
        back={{ label: financeCopy.invoice.seeAll, href: "/finance#invoices" }}
      />
    );
  if (form.kind !== "ok") return null;
  const of = invoice?.kind === "ok" ? invoice.data : null;
  const title = of ? copy.changeTitle(of.number) : copy.newTitle;
  const { data } = form;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          href={of ? invoiceHref(of.id) : "/finance#invoices"}
          className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 items-center rounded-sm text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {of ? copy.backTo(of.number) : financeCopy.invoice.back}
        </Link>
        <h2 className="min-w-0 text-lg font-semibold break-words">{title}</h2>
      </div>
      {of && of.status !== "draft" ? (
        <p>{copy.notDraft}</p>
      ) : (
        <>
          <p className="text-admin-ink-muted text-dense">{of ? copy.changeNote : copy.newNote}</p>
          <InvoiceForm
            start={of ? changeStart(of) : newStart(data, addDays(data.today, data.due_days))}
            clients={data.clients.map((c) => ({
              value: c.id,
              label: c.name,
              currency: c.currency,
            }))}
            dueDays={data.due_days}
          />
        </>
      )}
    </>
  );
}
