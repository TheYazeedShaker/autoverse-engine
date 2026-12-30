"use client";

import { Button, TextField } from "@autoverse/ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import Link from "../../../components/link";
import { useAction } from "../../../components/use-action";
import type { ActionResult } from "../../../lib/action-result";
import { Choose, Hint, Notice, useDialog } from "../../catalogue/markets/parts";
import { financeCopy } from "../copy";
import { invoiceHref } from "../query";
import { runInvoiceAction, sendInvoice } from "./actions";
import type { InvoiceRequest } from "./contract";
import { invoicesCopy as copy, invoicesFailure } from "./copy";
import { MAX, METHODS, readSigned } from "./limits";
import type { InvoiceActions } from "./view";

// What can be done to one invoice: change and send a draft, record a payment, void it, and say whether an email that
// nobody could confirm arrived. Sending, and voiding one that was sent, need its number typed.

// Each dialog keeps the invoice as it was when it opened: after "somebody else changed this first" the page has the new
// one, and a second press must be refused as well, not go through on what was typed for the old one.

interface DialogProps {
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}
const ask = (request: InvoiceRequest) => () => runInvoiceAction(request);

/** A question with something to fill in. `check` says what is wrong, or null when it can be sent. */
function Ask({
  title,
  description,
  label,
  unconfirmed = invoicesFailure.unconfirmed,
  confirm,
  wrong,
  action,
  children,
  opener,
  onClose,
  onDone,
}: DialogProps & {
  title: string;
  description: string;
  label: string;
  unconfirmed?: string;
  confirm?: boolean;
  wrong: boolean;
  action: () => Promise<ActionResult>;
  /** The fields; `tried` once somebody pressed the button. */
  children: (tried: boolean) => ReactNode;
}) {
  const [tried, setTried] = useState(false);
  const { busy, error, settled, run } = useAction({ onDone, unconfirmed });
  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (!wrong && !busy && !settled) run(action);
  }
  return (
    <ActionDialog
      confirm={confirm ?? false}
      title={title}
      description={description}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {children(tried)}
        <ActionFooter error={error} busy={busy} settled={settled} label={label} onClose={onClose} />
      </form>
    </ActionDialog>
  );
}

const Field = ({
  label,
  value,
  error,
  onChange,
  ...more
}: {
  label: string;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
  type?: string;
  max?: string;
  inputMode?: "decimal";
}) => (
  <TextField
    label={label}
    autoComplete="off"
    value={value}
    error={error}
    onChange={(e) => onChange(e.target.value)}
    {...more}
  />
);

const long = (text: string, max: number) => (text.trim().length > max ? copy.form.long(max) : null);

function Send({
  of: now,
  to: sendTo,
  ...dialog
}: DialogProps & { of: InvoiceActions; to: string }) {
  const [{ of, to }] = useState({ of: now, to: sendTo });
  const [typed, setTyped] = useState("");
  const wrong = typed.trim() !== of.number;
  return (
    <Ask
      confirm
      title={copy.send.title(of.number)}
      description={copy.send.note(to, of.total)}
      label={copy.send.label}
      unconfirmed={invoicesFailure.sendUnknown}
      wrong={wrong}
      action={() =>
        sendInvoice({
          id: of.id,
          typed_number: typed.trim(),
          send_to: to,
          expected_updated_at: of.updatedAt,
        })
      }
      {...dialog}
    >
      {(tried) => (
        <Field
          label={copy.send.typed(of.number)}
          value={typed}
          error={tried && wrong ? copy.typedWrong : null}
          onChange={setTyped}
        />
      )}
    </Ask>
  );
}

function Void({ of: now, ...dialog }: DialogProps & { of: InvoiceActions }) {
  const [of] = useState(now);
  const [why, setWhy] = useState("");
  const [typed, setTyped] = useState("");
  const noWhy = why.trim() ? long(why, MAX.reason) : copy.void.reasonNeeded;
  const wrong = !of.draft && typed.trim() !== of.number;
  return (
    <Ask
      confirm
      title={copy.void.title(of.number)}
      description={[
        of.draft ? copy.void.draft : copy.void.sent,
        of.billed && copy.void.billed,
        of.billedToday && copy.void.today,
      ]
        .filter(Boolean)
        .join(" ")}
      label={copy.void.label}
      wrong={wrong || noWhy !== null}
      action={ask({
        action: "void_invoice",
        input: {
          id: of.id,
          typed_number: of.draft ? null : typed.trim(),
          reason: why.trim(),
          expected_updated_at: of.updatedAt,
        },
      })}
      {...dialog}
    >
      {(tried) => (
        <>
          <Field
            label={copy.void.reason}
            value={why}
            error={tried ? noWhy : null}
            onChange={setWhy}
          />
          {of.draft ? null : (
            <Field
              label={copy.void.typed(of.number)}
              value={typed}
              error={tried && wrong ? copy.typedWrong : null}
              onChange={setTyped}
            />
          )}
        </>
      )}
    </Ask>
  );
}

function Pay({ of: now, ...dialog }: DialogProps & { of: InvoiceActions }) {
  const [of] = useState(now);
  const c = copy.payment;
  const [amount, setAmount] = useState(String(of.owed));
  const [on, setOn] = useState(of.today);
  const [how, setHow] = useState<(typeof METHODS)[number]>("bank transfer");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const figure = readSigned(amount, 2);
  const problems = {
    amount:
      figure === null || figure <= 0 ? c.wrong : figure > of.owed ? c.more(of.owedWords) : null,
    on: on && on <= of.today ? null : copy.form.dayNeeded,
    reference: long(reference, MAX.reference),
    note: long(note, MAX.notes),
  };
  return (
    <Ask
      title={c.title(of.number)}
      description={c.note(of.owedWords)}
      label={c.label}
      wrong={Object.values(problems).some(Boolean)}
      action={ask({
        action: "record_payment",
        input: {
          invoice_id: of.id,
          amount: figure ?? 0,
          paid_on: on,
          method: how,
          reference: reference.trim() || null,
          note: note.trim() || null,
          expected_updated_at: of.updatedAt,
        },
      })}
      {...dialog}
    >
      {(tried) => (
        <>
          <Field
            label={c.amount(copy.form.currencies[of.currency])}
            inputMode="decimal"
            value={amount}
            error={tried ? problems.amount : null}
            onChange={setAmount}
          />
          <Field
            label={c.on}
            type="date"
            max={of.today}
            value={on}
            error={tried ? problems.on : null}
            onChange={setOn}
          />
          <Choose
            label={c.how}
            value={how}
            options={METHODS.map((m) => ({ value: m, label: financeCopy.invoice.methods[m] }))}
            onChange={(v) => setHow(METHODS.find((m) => m === v) ?? "other")}
          />
          <Field
            label={c.reference}
            value={reference}
            error={problems.reference}
            onChange={setReference}
          />
          <Field label={c.noteLabel} value={note} error={problems.note} onChange={setNote} />
        </>
      )}
    </Ask>
  );
}

type Open = "send" | "void" | "pay" | "arrived" | "back";

export function InvoiceButtons({ of }: { of: InvoiceActions }) {
  const { open, notice, begin, close, done } = useDialog<Open>();
  const { may, email } = of;
  const s = copy.send;
  const cant = !may.send
    ? null
    : !of.to
      ? s.noAddress
      : of.missing === null
        ? s.unknownParts
        : of.missing.length > 0
          ? s.missing(of.missing.map((m) => s.parts[m]).join(", "))
          : null;
  const button = (what: Open, label: string, primary = false) => (
    <Button
      key={what}
      size="sm"
      variant={primary ? "primary" : "secondary"}
      className="min-h-11"
      onClick={(e) => begin(what, e.currentTarget)}
    >
      {label}
    </Button>
  );
  const dialog = (message: string) =>
    open && { opener: open.opener, onClose: close, onDone: () => done(message) };
  const settle = (arrived: boolean) =>
    ask({
      action: "settle_invoice_send",
      input: { send_id: email?.sendId ?? "", arrived },
    });
  const c = copy.sending;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {may.send && (cant === null || of.missing === null) && of.to
          ? button("send", s.button, true)
          : null}
        {may.change ? (
          <Button asChild size="sm" variant="secondary" className="min-h-11">
            <Link href={`${invoiceHref(of.id)}&change=1`} prefetch={false}>
              {copy.change}
            </Link>
          </Button>
        ) : null}
        {may.pay ? button("pay", copy.pay, true) : null}
        {may.void ? button("void", copy.void.button) : null}
      </div>
      {cant ? <Hint>{cant}</Hint> : null}
      <Notice>{notice}</Notice>
      {email ? (
        <section
          aria-label={c.title}
          className="admin-card border-admin-line text-dense flex flex-col gap-3 rounded-lg border px-4 py-4"
        >
          <h3 className="font-semibold">{c.title}</h3>
          <p>
            {email.state === "asked"
              ? c.asked(email.to)
              : email.state === "moving"
                ? c.onItsWay(email.to)
                : c.unknown(email.to)}
          </p>
          <div className="flex flex-wrap gap-2">
            {email.state === "unknown" ? button("arrived", c.arrived, true) : null}
            {email.state === "moving" ? (
              <Button asChild size="sm" variant="secondary" className="min-h-11">
                {/* Reads the page again. */}
                <a href={invoiceHref(of.id)}>{c.again}</a>
              </Button>
            ) : (
              button("back", c.didNot)
            )}
          </div>
        </section>
      ) : null}
      {open?.what === "send" && of.to ? (
        <Send of={of} to={of.to} {...dialog(s.sent(of.to))!} />
      ) : null}
      {open?.what === "void" ? <Void of={of} {...dialog(copy.void.done)!} /> : null}
      {open?.what === "pay" ? <Pay of={of} {...dialog(copy.payment.done)!} /> : null}
      {open?.what === "arrived" ? (
        <ConfirmAction
          title={c.arrivedTitle}
          consequence={c.arrivedNote(of.number)}
          label={c.arrived}
          unconfirmed={invoicesFailure.unconfirmed}
          action={settle(true)}
          {...dialog(c.settledSent)!}
        />
      ) : null}
      {open?.what === "back" ? (
        <ConfirmAction
          title={c.didNotTitle}
          consequence={c.didNotNote(of.number)}
          label={c.didNot}
          unconfirmed={invoicesFailure.unconfirmed}
          action={settle(false)}
          {...dialog(c.settledDraft)!}
        />
      ) : null}
    </>
  );
}

/** On a payment's row. */
export function VoidPayment({
  id,
  amount,
  day,
  updatedAt,
}: {
  id: number;
  amount: string;
  day: string;
  updatedAt: string;
}) {
  const { open, begin, close } = useDialog<{ seen: string }>();
  const [why, setWhy] = useState("");
  const c = copy.payment;
  const noWhy = why.trim() ? long(why, MAX.reason) : copy.void.reasonNeeded;
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-11"
        aria-label={c.voidOf(amount, day)}
        onClick={(e) => begin({ seen: updatedAt }, e.currentTarget)}
      >
        {c.void}
      </Button>
      {open ? (
        <Ask
          confirm
          title={c.voidTitle(amount)}
          description={c.voidNote}
          label={copy.void.label}
          wrong={noWhy !== null}
          action={ask({
            action: "void_payment",
            input: { id, reason: why.trim(), expected_updated_at: open.what.seen },
          })}
          opener={open.opener}
          onClose={close}
          onDone={close}
        >
          {(tried) => (
            <Field
              label={copy.void.reason}
              value={why}
              error={tried ? noWhy : null}
              onChange={setWhy}
            />
          )}
        </Ask>
      ) : null}
    </>
  );
}
