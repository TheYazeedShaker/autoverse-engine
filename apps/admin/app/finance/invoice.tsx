import Link from "../../components/link";
import { Suspense } from "react";
import { NameLink } from "../../components/name-link";
import { Failure } from "../../components/read-failure";
import { Fact, Facts, Rows } from "../../components/record-parts";
import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { RECORD } from "../../lib/shell/shapes";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { count, dayWords } from "../../lib/commercial/words";
import { dateIn } from "../../lib/overview/figures";
import { Line, Panel } from "../analytics/parts";
import { CurrentAdminLink } from "../catalogue/view-parts";
import { Badge } from "../leads/badge";
import { financeCopy } from "./copy";
import { loadWhere } from "./load";
import { invoiceLine } from "./model";
import { amountWords } from "./money";
import { invoiceHref } from "./query";
import { invoicesCopy } from "./invoices/copy";
import { InvoiceButtons, VoidPayment } from "./invoices/invoice-buttons";
import { invoiceActions } from "./invoices/view";
import {
  readInvoice,
  readInvoiceForm,
  readInvoiceToEdit,
  type InvoiceToEdit,
  type OneInvoice,
} from "./read";

// One invoice (A22): what is on it, what it adds up to, and what was paid. The figures are the
// database's own; nothing is added up here. It is printed in the current
// admin, and changed there too unless admin_invoices_edit is on (./invoices).

const copy = financeCopy.invoice;

export function Invoice({
  id,
  staff,
  changes,
}: {
  id: string;
  staff: StaffMember;
  /** admin_invoices_edit: it can be changed here, by who may. */
  changes: boolean;
}) {
  return (
    <Suspense
      key={id}
      fallback={<AreaSkeleton area="finance" label={copy.loading} parts={RECORD} />}
    >
      <Loaded id={id} staff={staff} changes={changes} />
    </Suspense>
  );
}

async function Loaded({
  id,
  staff,
  changes,
}: {
  id: string;
  staff: StaffMember;
  changes: boolean;
}) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [read, where] = await Promise.all([
    changes ? readInvoiceToEdit(supabase, id, log) : readInvoice(supabase, id, log),
    loadWhere(staff, changes),
  ]);
  if (read.kind !== "ok")
    return (
      <Failure
        kind={read.kind}
        words={copy.failures}
        retry={invoiceHref(id)}
        back={{ label: copy.seeAll, href: "/finance#invoices" }}
      />
    );
  const r = read.data;
  const today = dateIn("Africa/Cairo", new Date());
  const line = invoiceLine({ ...r, org_id: r.client.id, org_name: r.client.name }, today, where);
  const { states, late } = financeCopy.invoices;
  // Only a draft can be sent, so only then is it asked whether what it prints is there.
  const mine = isToEdit(r) && where.editor ? r : null;
  const form = mine?.status === "draft" ? await readInvoiceForm(supabase, log) : null;
  const actions =
    mine && invoiceActions(mine, form?.kind === "ok" ? form.data : null, today, Date.now());
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          href="/finance#invoices"
          className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 items-center rounded-sm text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {copy.back}
        </Link>
        <h2 className="min-w-0 text-lg font-semibold break-words">{r.number}</h2>
        <Badge tone={line.tone}>{states[line.state]}</Badge>
        {line.daysLate > 0 ? (
          <span className="text-admin-error text-xs font-semibold">{late(line.daysLate)}</span>
        ) : null}
        <div className="ms-auto flex flex-wrap gap-2">
          {line.action && !line.action.here ? (
            <CurrentAdminLink primary href={line.action.href}>
              {line.action.label}
            </CurrentAdminLink>
          ) : null}
          {line.print ? (
            <CurrentAdminLink href={line.print}>{financeCopy.current.print}</CurrentAdminLink>
          ) : null}
        </div>
      </div>
      {actions ? <InvoiceButtons of={actions} /> : null}
      <Panel id="invoice-details" title={copy.details}>
        <Facts>
          <Fact label={copy.client}>
            <NameLink name={line.client} href={line.clientHref} inLine />
          </Fact>
          <Fact label={copy.issued}>{dayWords(r.issue_date)}</Fact>
          <Fact label={copy.due}>{line.due}</Fact>
          <Fact label={copy.period}>
            {r.period_from && r.period_to
              ? `${dayWords(r.period_from)} to ${dayWords(r.period_to)}`
              : copy.noPeriod}
          </Fact>
          <Fact label={copy.made}>{r.auto_drafted ? copy.auto : copy.byHand}</Fact>
          {r.void_reason ? <Fact label={copy.voided}>{r.void_reason}</Fact> : null}
          {r.notes ? (
            <Fact label={copy.notes} wide>
              {r.notes}
            </Fact>
          ) : null}
        </Facts>
      </Panel>
      <Lines r={r} owed={line.owed !== null} />
      <Payments r={r} updatedAt={mine?.updated_at ?? null} />
      <p className="text-admin-ink-muted text-dense">
        {actions ? invoicesCopy.oneOnly : copy.viewOnly}
      </p>
    </>
  );
}

function Lines({ r, owed }: { r: OneInvoice; owed: boolean }) {
  const c = copy.columns;
  const sums = [
    { label: copy.subtotal, amount: r.subtotal },
    { label: r.tax_rate > 0 ? copy.tax(count(r.tax_rate)) : copy.noTax, amount: r.tax },
    { label: copy.total, amount: r.total, strong: true },
    { label: copy.paid, amount: r.paid },
    // A draft isn't owed yet, and a void one never.
    ...(owed ? [{ label: copy.owed, amount: r.outstanding, strong: true }] : []),
  ];
  return (
    <Panel id="invoice-lines" title={copy.lines}>
      {r.lines.length === 0 ? (
        <Line>{copy.noLines}</Line>
      ) : (
        <Rows
          caption={copy.lines}
          columns={[
            { header: c.what },
            { header: c.kind },
            { header: c.quantity, number: true },
            { header: c.each, number: true },
            { header: c.amount, number: true },
          ]}
          rows={r.lines.map((l) => ({
            key: l.id,
            cells: [
              <span key="what" className="flex flex-col">
                {l.description}
                {l.description_ar && l.description_ar !== l.description ? (
                  <span lang="ar" dir="rtl" className="text-admin-ink-muted w-fit font-normal">
                    {l.description_ar}
                  </span>
                ) : null}
              </span>,
              financeCopy.kinds[l.kind],
              count(l.quantity),
              amountWords(l.unit_price, r.currency),
              amountWords(l.amount, r.currency),
            ],
          }))}
        />
      )}
      <dl className="border-admin-line ms-auto flex w-full flex-col gap-1 border-t px-4 py-3 md:max-w-80">
        {sums.map((s) => (
          <div
            key={s.label}
            className={`flex justify-between gap-3 ${s.strong ? "font-semibold" : ""}`}
          >
            <dt>{s.label}</dt>
            <dd className="tabular-nums">{amountWords(s.amount, r.currency)}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

const isToEdit = (r: OneInvoice | InvoiceToEdit): r is InvoiceToEdit => "updated_at" in r;

/** updatedAt: for who may void one here. */
function Payments({ r, updatedAt }: { r: OneInvoice; updatedAt: string | null }) {
  const c = copy.paymentColumns;
  return (
    <Panel id="invoice-payments" title={copy.payments}>
      {r.payments.length === 0 ? (
        <Line>{copy.noPayments}</Line>
      ) : (
        <Rows
          caption={copy.payments}
          columns={[
            { header: c.on },
            { header: c.how },
            { header: c.note },
            { header: c.amount, number: true },
            ...(updatedAt ? [{ header: invoicesCopy.payment.void }] : []),
          ]}
          rows={r.payments.map((p) => ({
            key: p.id,
            cells: [
              dayWords(p.paid_on),
              copy.methods[p.method],
              [p.reference, p.note].filter(Boolean).join(" · ") || financeCopy.figures.unknown,
              <span key="amount" className="flex flex-col items-end">
                <span className={p.voided_at ? "line-through" : undefined}>
                  {amountWords(p.amount, p.currency)}
                </span>
                {p.voided_at ? (
                  <span className="text-admin-ink-muted text-xs">
                    {copy.voidPayment(p.void_reason)}
                  </span>
                ) : null}
              </span>,
              ...(updatedAt
                ? [
                    p.voided_at ? (
                      "–"
                    ) : (
                      <VoidPayment
                        key="void"
                        id={p.id}
                        amount={amountWords(p.amount, p.currency)}
                        day={dayWords(p.paid_on)}
                        updatedAt={updatedAt}
                      />
                    ),
                  ]
                : []),
            ],
          }))}
        />
      )}
    </Panel>
  );
}
