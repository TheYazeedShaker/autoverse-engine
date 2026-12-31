"use client";

import { Button } from "@autoverse/ui";
import { useId, useState } from "react";
import { Ask, type DialogProps } from "../../../components/ask-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import { Choose, Notice, useDialog } from "../../catalogue/markets/parts";
import { changeReport, sendReport } from "./actions";
import type { ReportRequest } from "./contract";
import { reportCopy as copy, reportFailure } from "./copy";
import { LENGTHS } from "./story";
import { reportHref, type LastEmail } from "./view";

// What we do to a report before the client has it: write the note, send it, and say whether an email that nobody could
// confirm arrived. Each dialog keeps the report as it was when it opened, so what is sent is what was looked at.

export interface ReportOf {
  client: { id: string; name: string };
  /** "2027-01", and as its first day. */
  month: string;
  firstDay: string;
  monthName: string;
  note: string | null;
  updatedAt: string | null;
  addresses: string[];
  mark: string;
  subject: string;
  lines: string[];
  sent: boolean;
  may: { note: boolean; send: boolean };
  email: LastEmail | null;
}

const ask = (request: ReportRequest) => () => changeReport(request);
const seen = (of: ReportOf) => ({
  organisation_id: of.client.id,
  month: of.firstDay,
  expected_updated_at: of.updatedAt,
});

function NoteForm({ of: now, ...dialog }: DialogProps & { of: ReportOf }) {
  const [of] = useState(now);
  const [note, setNote] = useState(of.note ?? "");
  const id = useId();
  const long = note.trim().length > LENGTHS.note;
  return (
    <Ask
      title={copy.note.title}
      description={copy.note.description}
      label={copy.note.save}
      unconfirmed={reportFailure.unconfirmed}
      wrong={long}
      action={ask({
        action: "save_client_report",
        input: { ...seen(of), note: note.trim() || null, lang: "en" },
      })}
      {...dialog}
    >
      {() => (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-fg text-sm font-medium">
            {copy.note.label}
          </label>
          <textarea
            id={id}
            rows={6}
            value={note}
            dir="auto"
            aria-invalid={long || undefined}
            aria-describedby={`${id}-count`}
            onChange={(e) => setNote(e.target.value)}
            className="border-fg-muted bg-field text-on-field focus-visible:outline-admin-focus w-full resize-y rounded-md border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
          />
          <p
            id={`${id}-count`}
            className={`text-sm ${long ? "admin-form-error font-medium" : "text-admin-ink-muted"}`}
          >
            {long ? copy.note.long(LENGTHS.note) : `${note.trim().length} / ${LENGTHS.note}`}
          </p>
        </div>
      )}
    </Ask>
  );
}

function SendForm({
  of: now,
  onSent,
  ...dialog
}: Omit<DialogProps, "onDone"> & { of: ReportOf; onSent: (to: string) => void }) {
  const [of] = useState(now);
  const [to, setTo] = useState(of.addresses[0] ?? "");
  const words = copy.send;
  return (
    <Ask
      confirm
      title={words.title(of.client.name, of.monthName)}
      description={[of.sent ? words.noteAgain : words.note, of.note ? null : words.withoutNote]
        .filter(Boolean)
        .join(" ")}
      label={words.label}
      unconfirmed={reportFailure.sendUnknown}
      wrong={!to}
      action={() =>
        sendReport({
          ...seen(of),
          send_to: to,
          subject: of.subject,
          lines: of.lines,
          figures_mark: of.mark,
        })
      }
      onDone={() => onSent(to)}
      {...dialog}
    >
      {() => (
        <Choose
          label={words.to}
          value={to}
          options={of.addresses.map((a) => ({ value: a, label: a }))}
          onChange={setTo}
        />
      )}
    </Ask>
  );
}

export function ReportForms({ of }: { of: ReportOf }) {
  const { open, notice, begin, close, done } = useDialog<"note" | "send" | "arrived" | "not">();
  const { may, email } = of;
  const button = (what: "note" | "send" | "arrived" | "not", label: string, primary = false) => (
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
    ask({ action: "settle_report_send", input: { send_id: email?.sendId ?? "", arrived } });
  const s = copy.sending;
  return (
    <>
      {may.note || may.send ? (
        <div className="flex flex-wrap items-center gap-2">
          {may.send ? button("send", of.sent ? copy.send.again : copy.send.button, !of.sent) : null}
          {may.note ? button("note", of.note ? copy.note.change : copy.note.write) : null}
        </div>
      ) : null}
      <Notice>{notice}</Notice>
      {email ? (
        <section
          aria-label={s.title}
          className="bg-admin-well flex flex-col gap-3 rounded-lg px-4 py-4"
        >
          <p className="break-words">
            {email.state === "asked"
              ? s.asked(email.to)
              : email.state === "moving"
                ? s.onItsWay(email.to)
                : s.unknown(email.to)}
          </p>
          <div className="flex flex-wrap gap-2">
            {email.state === "unknown" ? button("arrived", s.arrived, true) : null}
            {email.state === "moving" ? (
              <Button asChild size="sm" variant="secondary" className="min-h-11">
                {/* Reads the page again. */}
                <a href={reportHref(of.client.id, of.month)}>{s.again}</a>
              </Button>
            ) : (
              button("not", s.didNot)
            )}
          </div>
        </section>
      ) : null}
      {open?.what === "note" ? <NoteForm of={of} {...dialog(copy.note.done)!} /> : null}
      {open?.what === "send" ? (
        <SendForm
          of={of}
          opener={open.opener}
          onClose={close}
          onSent={(to) => done(copy.send.done(to))}
        />
      ) : null}
      {open?.what === "arrived" ? (
        <ConfirmAction
          title={s.arrivedTitle}
          consequence={s.arrivedNote}
          label={s.arrived}
          unconfirmed={reportFailure.unconfirmed}
          action={settle(true)}
          {...dialog(s.settledSent)!}
        />
      ) : null}
      {open?.what === "not" ? (
        <ConfirmAction
          title={s.didNotTitle}
          consequence={s.didNotNote}
          label={s.didNot}
          unconfirmed={reportFailure.unconfirmed}
          action={settle(false)}
          {...dialog(s.settledNot)!}
        />
      ) : null}
    </>
  );
}
