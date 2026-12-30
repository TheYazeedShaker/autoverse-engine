"use client";

import { Button, TextField } from "@autoverse/ui";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { FormMessage } from "../../../components/form-message";
import { useAction } from "../../../components/use-action";
import { Choose } from "../../catalogue/markets/parts";
import type { Choice } from "../../catalogue/markets/view";
import { financeCopy } from "../copy";
import { amountWords } from "../money";
import { invoiceHref } from "../query";
import type { LineKind } from "../read";
import { saveDraft } from "./actions";
import type { DraftInput } from "./contract";
import { invoicesCopy, invoicesFailure } from "./copy";
import { addDays, KINDS, MAX, readSigned, sumsOf } from "./limits";
import { emptyLine, type FormLine, type FormStart } from "./view";

// A draft's form, on a page of its own: a new one, or one that is still a draft. The sums follow what is typed, by the
// database's own rounding; the saved ones are the database's. Saved, it opens the invoice.

const copy = invoicesCopy.form;
const PANEL =
  "admin-card border-admin-line flex min-w-0 flex-col gap-4 rounded-lg border px-4 py-4";

interface Problem {
  description: string | null;
  descriptionAr: string | null;
  quantity: string | null;
  price: string | null;
}
function check(line: FormLine): { problem: Problem; quantity: number; price: number } {
  const quantity = readSigned(line.quantity, 3);
  const price = readSigned(line.price, 2);
  const long = (text: string) => (text.trim().length > MAX.line ? copy.long(MAX.line) : null);
  return {
    quantity: quantity ?? 0,
    price: price ?? 0,
    problem: {
      description: line.description.trim() ? long(line.description) : copy.whatNeeded,
      descriptionAr: long(line.descriptionAr),
      quantity: !quantity || Math.abs(quantity) > MAX.quantity ? copy.quantityWrong : null,
      price: price === null || Math.abs(price) > MAX.price ? copy.eachWrong : null,
    },
  };
}

export function InvoiceForm({
  start,
  clients,
  dueDays,
}: {
  start: FormStart;
  /** By name, each with the currency it pays in. */
  clients: (Choice & { currency: "USD" | "EGP" })[];
  dueDays: number;
}) {
  const router = useRouter();
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const set = <K extends keyof FormStart>(key: K, value: FormStart[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const setLine = (key: number, change: Partial<FormLine>) =>
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l) => (l.key === key ? { ...l, ...change } : l)),
    }));
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, error, settled, run } = useAction({
    onDone: () => undefined,
    unconfirmed: invoicesFailure.unconfirmed,
  });

  const lines = form.lines.map((line) => ({ line, ...check(line) }));
  const tax = readSigned(form.tax, 2);
  const taxRate = tax === null || tax < 0 || tax > 100 ? null : Number((tax / 100).toFixed(4));
  const sums = sumsOf(
    lines.map((l) => ({ quantity: l.quantity, unit_price: l.price })),
    taxRate ?? 0,
  );
  const words = (amount: number) => amountWords(amount, form.currency);
  const problems = {
    client: form.client ? null : copy.clientNeeded,
    issued: form.issued ? null : copy.dayNeeded,
    due: !form.due ? copy.dayNeeded : form.due < form.issued ? copy.dueEarly : null,
    period: Boolean(form.from) !== Boolean(form.to) || form.to < form.from ? copy.period : null,
    tax: taxRate === null ? copy.taxWrong : null,
    notes: form.notes.trim().length > MAX.notes ? copy.long(MAX.notes) : null,
    sum: sums.subtotal < 0 ? copy.below : sums.total > 999_999_999_999 ? copy.tooMuch : null,
  };
  const wrong =
    Object.values(problems).some(Boolean) ||
    lines.some((l) => Object.values(l.problem).some(Boolean));
  const say = (problem: string | null) => (tried ? problem : null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (wrong || taxRate === null) {
      // To the first field that says why, once it is marked.
      const element = event.currentTarget;
      requestAnimationFrame(() =>
        element.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
      return;
    }
    const input: DraftInput = {
      id: form.id,
      organisation_id: form.client,
      currency: form.currency,
      issue_date: form.issued,
      due_date: form.due,
      period_from: form.from || null,
      period_to: form.to || null,
      tax_rate: taxRate,
      notes: form.notes.trim() || null,
      lines: lines.map(({ line, quantity, price }) => ({
        id: line.id,
        description: line.description.trim(),
        description_ar: line.descriptionAr.trim() || null,
        kind: line.kind,
        quantity,
        unit_price: price,
      })),
      expected_updated_at: form.updatedAt,
    };
    run(async () => {
      const answer = await saveDraft(input);
      if (answer.kind === "done") {
        setSaved(answer.id);
        router.push(invoiceHref(answer.id));
      }
      return answer;
    });
  }
  const waiting = busy || saved !== null;

  return (
    <form
      method="post"
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-3 [--av-status-error:var(--av-admin-error)]"
    >
      <div className={PANEL}>
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {form.id ? (
            <TextField label={copy.client} value={form.clientName ?? ""} readOnly />
          ) : (
            <Choose
              label={copy.client}
              value={form.client}
              options={[{ value: "", label: copy.chooseClient }, ...clients]}
              error={say(problems.client) ?? undefined}
              onChange={(client) =>
                setForm((f) => ({
                  ...f,
                  client,
                  // An invoice is in the currency its client pays in, until somebody says otherwise.
                  currency: clients.find((c) => c.value === client)?.currency ?? f.currency,
                }))
              }
            />
          )}
          <Choose
            label={copy.currency}
            value={form.currency}
            options={(["USD", "EGP"] as const).map((c) => ({
              value: c,
              label: copy.currencies[c],
            }))}
            onChange={(c) => set("currency", c === "EGP" ? "EGP" : "USD")}
          />
          <TextField
            type="date"
            label={copy.issued}
            value={form.issued}
            error={say(problems.issued)}
            onChange={(e) => {
              const issued = e.target.value;
              setForm((f) => ({
                ...f,
                issued,
                // A new one keeps its days to pay.
                due: issued && !f.id ? addDays(issued, dueDays) : f.due,
              }));
            }}
          />
          <TextField
            type="date"
            label={copy.due}
            value={form.due}
            error={say(problems.due)}
            onChange={(e) => set("due", e.target.value)}
          />
          <TextField
            type="date"
            label={copy.from}
            value={form.from}
            error={say(problems.period)}
            onChange={(e) => set("from", e.target.value)}
          />
          <TextField
            type="date"
            label={copy.to}
            value={form.to}
            onChange={(e) => set("to", e.target.value)}
          />
          <TextField
            label={copy.tax}
            inputMode="decimal"
            autoComplete="off"
            value={form.tax}
            error={say(problems.tax)}
            onChange={(e) => set("tax", e.target.value)}
          />
        </div>
        <TextField
          label={copy.notes}
          autoComplete="off"
          value={form.notes}
          error={say(problems.notes)}
          onChange={(e) => set("notes", e.target.value)}
        />
      </div>

      <section aria-label={copy.lines} className={PANEL}>
        <h3 className="font-semibold">{copy.lines}</h3>
        {lines.map(({ line, problem }, i) => (
          <fieldset
            key={line.key}
            className="border-admin-line grid min-w-0 grid-cols-2 items-start gap-3 border-t pt-4 lg:grid-cols-12"
          >
            <legend className="sr-only">{copy.line(i + 1)}</legend>
            <TextField
              className="col-span-2 lg:col-span-6"
              label={copy.what}
              autoComplete="off"
              value={line.description}
              error={say(problem.description)}
              onChange={(e) => setLine(line.key, { description: e.target.value })}
            />
            <TextField
              className="col-span-2 lg:col-span-6"
              label={copy.whatAr}
              lang="ar"
              dir="rtl"
              autoComplete="off"
              value={line.descriptionAr}
              error={say(problem.descriptionAr)}
              onChange={(e) => setLine(line.key, { descriptionAr: e.target.value })}
            />
            <div className="col-span-2 lg:col-span-4">
              <Choose
                label={copy.kind}
                value={line.kind}
                options={KINDS.map((k) => ({ value: k, label: financeCopy.kinds[k] }))}
                onChange={(v) =>
                  setLine(line.key, { kind: KINDS.find((k): k is LineKind => k === v) ?? "other" })
                }
              />
            </div>
            <TextField
              className="lg:col-span-2"
              label={copy.quantity}
              inputMode="decimal"
              autoComplete="off"
              value={line.quantity}
              error={say(problem.quantity)}
              onChange={(e) => setLine(line.key, { quantity: e.target.value })}
            />
            <TextField
              className="lg:col-span-2"
              label={copy.each}
              inputMode="decimal"
              autoComplete="off"
              value={line.price}
              error={say(problem.price)}
              onChange={(e) => setLine(line.key, { price: e.target.value })}
            />
            <dl className="flex flex-col gap-1.5 lg:col-span-2">
              <dt className="text-fg text-sm font-medium">{copy.amount}</dt>
              <dd className="flex min-h-11 items-center font-semibold tabular-nums">
                {words(sums.lines[i] ?? 0)}
              </dd>
            </dl>
            <div className="flex min-h-11 items-end justify-end self-end lg:col-span-2">
              {form.lines.length > 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="min-h-11"
                  aria-label={copy.removeLine(i + 1)}
                  onClick={() =>
                    set(
                      "lines",
                      form.lines.filter((l) => l.key !== line.key),
                    )
                  }
                >
                  {copy.remove}
                </Button>
              ) : null}
            </div>
            {line.billed ? (
              <p className="text-admin-ink-muted col-span-full text-xs">{copy.billed}</p>
            ) : null}
          </fieldset>
        ))}
        {form.lines.length < MAX.lines ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="min-h-11 self-start"
            onClick={() =>
              setForm((f) => ({
                ...f,
                lines: [...f.lines, emptyLine(Math.max(...f.lines.map((l) => l.key)) + 1)],
              }))
            }
          >
            {copy.add}
          </Button>
        ) : null}
        <dl className="border-admin-line ms-auto flex w-full flex-col gap-1 border-t pt-3 md:max-w-80">
          {(
            [
              [copy.subtotal, sums.subtotal],
              [copy.taxSum, sums.tax],
              [copy.total, sums.total],
            ] as const
          ).map(([label, amount]) => (
            <div
              key={label}
              className={`flex justify-between gap-3 ${label === copy.total ? "font-semibold" : ""}`}
            >
              <dt>{label}</dt>
              <dd className="tabular-nums">{words(amount)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <FormMessage message={error ?? say(problems.sum)} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={waiting}
          onClick={() => router.push(form.id ? invoiceHref(form.id) : "/finance#invoices")}
        >
          {settled ? "Close" : "Cancel"}
        </Button>
        {settled ? null : (
          <Button type="submit" className="min-h-11" loading={waiting}>
            {copy.save}
          </Button>
        )}
      </div>
    </form>
  );
}
