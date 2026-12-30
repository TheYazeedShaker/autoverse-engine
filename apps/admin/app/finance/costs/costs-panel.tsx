"use client";

import { Button, Checkbox, TextField } from "@autoverse/ui";
import { useState, type FormEvent } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import { useAction } from "../../../components/use-action";
import { Opener } from "../../analytics/parts";
import { Choose, Hint, LINE, Notice, useDialog } from "../../catalogue/markets/parts";
import type { Choice } from "../../catalogue/markets/view";
import { financeCopy } from "../copy";
import { amountWords } from "../money";
import { runCostAction } from "./actions";
import type { CostRequest } from "./contract";
import { costsCopy as copy, costsFailure } from "./copy";
import { NOTE_MAX, readNumber, TYPED } from "./limits";
import type { CostLine, CostMonthLines, TypedCategory } from "./view";

// The costs somebody typed, month by month, for who may change them. The dialog says the amount, the currency and
// the month back before anything is sent. A change says when the page last saw the
// cost change, so somebody else's in between is never saved over.

type Open = { kind: "save"; of: CostLine | null } | { kind: "remove"; of: CostLine };

export function CostsPanel({
  months,
  clients,
}: {
  months: CostMonthLines[];
  /** Clients a cost can be for, by name. */
  clients: Choice[];
}) {
  const { open, notice, begin, close, done } = useDialog<Open>();
  const row = (line: CostLine) => (
    <li key={line.id} className={LINE}>
      <span className="flex min-w-0 flex-1 basis-56 flex-col">
        <span>
          <b className="font-semibold">{financeCopy.categories[line.category]}</b>{" "}
          <span className="tabular-nums">{line.words}</span>
        </span>
        <span className="text-admin-ink-muted text-xs wrap-anywhere empty:hidden">
          {line.about}
        </span>
      </span>
      <span className="flex gap-2">
        {(["save", "remove"] as const).map((kind) => (
          <Button
            key={kind}
            size="sm"
            variant="secondary"
            className="min-h-11"
            aria-label={(kind === "save" ? copy.changeOf : copy.removeOf)(line.what)}
            onClick={(e) => begin({ kind, of: line }, e.currentTarget)}
          >
            {kind === "save" ? copy.change : copy.remove}
          </Button>
        ))}
      </span>
    </li>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="me-auto">
          <Hint>{copy.note}</Hint>
          <Notice>{notice}</Notice>
        </div>
        <Button
          size="sm"
          className="min-h-11"
          onClick={(e) => begin({ kind: "save", of: null }, e.currentTarget)}
        >
          {copy.add}
        </Button>
      </div>
      {months.map(({ month, name, lines }, i) =>
        i > 0 && lines.length === 0 ? null : (
          <details key={month} open={i === 0} className="group border-admin-line border-t">
            <summary className="focus-visible:outline-admin-focus flex min-h-11 cursor-pointer items-center font-semibold focus-visible:outline-2">
              <Opener>{name}</Opener>
            </summary>
            {lines.length === 0 ? <Hint>{copy.none}</Hint> : <ul>{lines.map(row)}</ul>}
          </details>
        ),
      )}
      {open?.what.kind === "save" ? (
        <Save
          of={open.what.of}
          months={months.map((m) => ({ value: m.month, label: m.name }))}
          clients={clients}
          opener={open.opener}
          onClose={close}
          onDone={() => done(copy.saved)}
        />
      ) : null}
      {open?.what.kind === "remove" ? (
        <Remove
          of={open.what.of}
          opener={open.opener}
          onClose={close}
          onDone={() => done(copy.removed)}
        />
      ) : null}
    </>
  );
}

interface DialogProps {
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}

const Remove = ({ of, ...dialog }: DialogProps & { of: CostLine }) => (
  <ConfirmAction
    title={copy.removeTitle(of.what)}
    consequence={(of.comesBack ? copy.comesBack : copy.removeNote)(of.words, of.monthName)}
    label={copy.removeLabel}
    unconfirmed={costsFailure.unconfirmed}
    action={() =>
      runCostAction({
        action: "remove_cost",
        input: { id: of.id, expected_updated_at: of.updatedAt },
      } satisfies CostRequest)
    }
    {...dialog}
  />
);

function Save({
  of,
  months,
  clients,
  opener,
  onClose,
  onDone,
}: DialogProps & { of: CostLine | null; months: Choice[]; clients: Choice[] }) {
  const [month, setMonth] = useState(of?.month ?? months[0]?.value ?? "");
  const [category, setCategory] = useState<TypedCategory>(of?.category ?? "other");
  const [amount, setAmount] = useState(of ? String(of.amount) : "");
  const [currency, setCurrency] = useState(of?.currency ?? "USD");
  const [client, setClient] = useState(of?.client ?? "");
  const [note, setNote] = useState(of?.note ?? "");
  const [repeats, setRepeats] = useState(of?.repeats ?? false);
  const [tried, setTried] = useState(false);
  const figure = readNumber(amount, 2);
  const [asking, setAsking] = useState<CostRequest | null>(null);
  // The one that was sent, so its answer isn't shown beside another.
  const [sent, setSent] = useState<CostRequest | null>(null);
  const { busy, error, settled, run } = useAction({
    onDone,
    unconfirmed: costsFailure.unconfirmed,
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (figure === null || note.trim().length > NOTE_MAX) return;
    setAsking({
      action: "save_cost",
      input: {
        id: of?.id ?? null,
        month,
        category,
        amount: figure,
        currency,
        organisation_id: client || null,
        note: note.trim() || null,
        recurring: repeats,
        expected_updated_at: of?.updatedAt ?? null,
      },
    });
  }
  if (asking && figure !== null) {
    const s = copy.sure;
    const say = (n: number, c: CostLine["currency"], what: TypedCategory, m: string) =>
      s.cost(amountWords(n, c), copy.currencies[c], financeCopy.categories[what], m);
    const now = say(
      figure,
      currency,
      category,
      months.find((m) => m.value === month)?.label ?? month,
    );
    const was = of && say(of.amount, of.currency, of.category, of.monthName);
    return (
      <ActionDialog
        confirm
        title={of ? s.change : s.add}
        description={[
          now,
          client && s.client(clients.find((c) => c.value === client)?.label ?? copy.goneClient),
          repeats && s.repeats,
          was && was !== now && s.was(was.slice(0, -1)),
        ]
          .filter(Boolean)
          .join(" ")}
        busy={busy}
        opener={opener}
        onClose={onClose}
      >
        <ActionFooter
          error={sent === asking ? error : null}
          busy={busy}
          settled={settled}
          label={of ? copy.save : copy.add}
          onClose={settled ? onClose : () => setAsking(null)}
          onConfirm={() => {
            setSent(asking);
            run(() => runCostAction(asking));
          }}
        />
      </ActionDialog>
    );
  }
  return (
    <ActionDialog
      title={of ? copy.changeTitle : copy.addTitle}
      description={of ? copy.changeNote : copy.addNote}
      busy={false}
      opener={opener}
      onClose={onClose}
    >
      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <Choose label={copy.month} value={month} options={months} onChange={setMonth} />
        <Choose
          label={copy.category}
          value={category}
          options={TYPED.map((c) => ({ value: c, label: financeCopy.categories[c] }))}
          onChange={(v) => setCategory(TYPED.find((c) => c === v) ?? "other")}
        />
        <TextField
          label={copy.amount}
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          error={tried && figure === null ? copy.amountWrong : null}
          onChange={(e) => setAmount(e.target.value)}
        />
        <Choose
          label={copy.currency}
          value={currency}
          options={(["USD", "EGP"] as const).map((c) => ({ value: c, label: copy.currencies[c] }))}
          onChange={(v) => setCurrency(v === "EGP" ? "EGP" : "USD")}
        />
        <Choose
          label={copy.client}
          value={client}
          options={[
            { value: "", label: copy.noClient },
            // A client that isn't on the list any more stays until another is chosen.
            ...(of?.client && !clients.some((c) => c.value === of.client)
              ? [{ value: of.client, label: copy.goneClient }]
              : []),
            ...clients,
          ]}
          onChange={setClient}
        />
        <TextField
          label={copy.noteLabel}
          autoComplete="off"
          value={note}
          error={note.trim().length > NOTE_MAX ? copy.noteLong : null}
          onChange={(e) => setNote(e.target.value)}
        />
        <Checkbox label={copy.repeats} checked={repeats} onCheckedChange={setRepeats} />
        <ActionFooter
          error={null}
          busy={false}
          settled={false}
          label={copy.next}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
