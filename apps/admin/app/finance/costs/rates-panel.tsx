"use client";

import { Button, TextField } from "@autoverse/ui";
import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { useAction } from "../../../components/use-action";
import { Opener } from "../../analytics/parts";
import { Hint, LINE, Notice, useDialog } from "../../catalogue/markets/parts";
import { runCostAction } from "./actions";
import type { CostRequest } from "./contract";
import { costsCopy, costsFailure } from "./copy";
import { usdCopy } from "../usd-copy";
import { NOTE_MAX, RATE_MAX, readNumber } from "./limits";
import type { RateLine } from "./view";

// The exchange rate of each month. The dialog says it back before it is sent. A change
// says which rate the page showed.

const copy = costsCopy.rates;
/** The months somebody still sets; the ones before are behind one press. */
const SHOWN = 3;

/** `dollars`: this page's totals are in dollars too, so a rate changes them. */
export function RatesPanel({ lines, dollars }: { lines: RateLine[]; dollars: boolean }) {
  const { open, notice, begin, close, done } = useDialog<RateLine>();
  const row = (line: RateLine) => (
    <li key={line.month} className={LINE}>
      <span className="flex min-w-0 flex-1 basis-40 flex-col">
        <span>
          {line.name} <b className="font-semibold tabular-nums">{line.rate ?? copy.none}</b>
        </span>
        <span className="text-admin-ink-muted text-xs wrap-anywhere empty:hidden">{line.note}</span>
      </span>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-11"
        aria-label={(line.rate === null ? copy.setOf : copy.changeOf)(line.name)}
        onClick={(e) => begin(line, e.currentTarget)}
      >
        {line.rate === null ? copy.set : costsCopy.change}
      </Button>
    </li>
  );
  return (
    <>
      <Hint>{copy.note}</Hint>
      <Notice>{notice}</Notice>
      <ul>{lines.slice(0, SHOWN).map(row)}</ul>
      {lines.length > SHOWN ? (
        <details className="group border-admin-line border-t">
          <summary className="focus-visible:outline-admin-focus flex min-h-11 cursor-pointer items-center font-semibold focus-visible:outline-2">
            <Opener>{copy.earlier}</Opener>
          </summary>
          <ul>{lines.slice(SHOWN).map(row)}</ul>
        </details>
      ) : null}
      {open ? (
        <Rate
          of={open.what}
          note={dollars ? usdCopy.dialogNote : copy.dialogNote}
          opener={open.opener}
          onClose={close}
          onDone={() => done(copy.saved(open.what.name))}
        />
      ) : null}
    </>
  );
}

function Rate({
  of,
  note: about,
  opener,
  onClose,
  onDone,
}: {
  of: RateLine;
  note: string;
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}) {
  const [rate, setRate] = useState(of.rate === null ? "" : String(of.rate));
  const [note, setNote] = useState(of.note ?? "");
  const [tried, setTried] = useState(false);
  const read = readNumber(rate, 6);
  const figure = read !== null && read > 0 && read <= RATE_MAX ? read : null;
  const [asking, setAsking] = useState<CostRequest | null>(null);
  // The one that was sent, so its answer isn't shown beside another.
  const [sent, setSent] = useState<CostRequest | null>(null);
  const { busy, error, settled, run } = useAction({
    onDone,
    unconfirmed: costsFailure.unconfirmed,
  });
  if (asking && figure !== null) {
    const s = costsCopy.sure;
    return (
      <ActionDialog
        confirm
        title={s.rate}
        description={[
          s.one(String(figure), of.name),
          of.rate !== null && of.rate !== figure && s.was(String(of.rate)),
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
          label={costsCopy.save}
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
      title={copy.dialog(of.name)}
      description={about}
      busy={false}
      opener={opener}
      onClose={onClose}
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (figure === null || note.trim().length > NOTE_MAX) return;
          setAsking({
            action: "set_fx_rate",
            input: {
              month: of.month,
              usd_to_egp: figure,
              note: note.trim() || null,
              expected_usd_to_egp: of.rate,
            },
          });
        }}
      >
        <TextField
          label={copy.rate}
          inputMode="decimal"
          autoComplete="off"
          value={rate}
          error={tried && figure === null ? copy.wrong : null}
          onChange={(e) => setRate(e.target.value)}
        />
        <TextField
          label={costsCopy.noteLabel}
          autoComplete="off"
          value={note}
          error={note.trim().length > NOTE_MAX ? costsCopy.noteLong : null}
          onChange={(e) => setNote(e.target.value)}
        />
        <ActionFooter
          error={null}
          busy={false}
          settled={false}
          label={costsCopy.next}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
