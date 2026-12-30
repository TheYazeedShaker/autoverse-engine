"use client";

import { Button } from "@autoverse/ui";
import Link from "../../../components/link";
import { unstable_rethrow } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { usePageReady } from "../../../components/use-page-ready";
import { Badge } from "../badge";
import { LEAD_STATUSES, STATUS_WORDS, TYPE_WORDS, type LeadStatus } from "../lead-words";
import { ContactValue } from "./contact-value";
import { detailCopy as copy, failureCopy, NOTE_MAX_LENGTH } from "./copy";
import { NativeSelect } from "./native-select";
import type { LeadActions, LeadDetailView, Reveal, SaveResult } from "./types";
import { shortTime } from "./when";

// One lead, as the approved Leads design draws it. Left out because nothing holds the data (D11): assignment, reassigning, the response-time target, the
// preferred showroom, prior leads and the campaign. "Close as spam" is the status Closed: there is no
// spam mark to keep.
//
// `reveal` is given only to someone who may show a phone or email, and `actions` only to someone who may
// work leads. Without either the page is read-only: masked contact details, no note box, no status change.

export interface LeadDetailProps {
  lead: LeadDetailView;
  backHref: string;
  /** The statuses it can have, in order. */
  statuses?: readonly LeadStatus[];
  reveal?: Reveal;
  actions?: LeadActions;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense flex flex-col gap-3 rounded-lg border px-4 py-4"
    >
      <h3 id={id} className="font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-2">
      <dt className="text-admin-ink-muted text-xs">{label}</dt>
      <dd className="min-w-0 text-xs break-words">{children}</dd>
    </div>
  );
}

const Value = ({ children }: { children: string }) => <b className="text-admin-ink">{children}</b>;

/** One save at a time, with what came of it. A call that never answered is not called a failure. */
function useSave() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const save = (
    call: () => Promise<SaveResult>,
    words: { saved: string; notSaved: string },
    onSaved?: () => void,
  ) =>
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await call();
        if (result.ok) onSaved?.();
        setMessage(
          result.ok
            ? { ok: true, text: words.saved }
            : {
                ok: false,
                text: result.unconfirmed ? result.reason : `${words.notSaved} ${result.reason}`,
              },
        );
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out) is Next's to follow
        setMessage({ ok: false, text: failureCopy.unconfirmed });
      }
    });
  const status = (
    <p
      role="status"
      className={`text-xs ${message?.ok === false ? "text-admin-error" : "text-admin-success"}`}
    >
      {message?.text}
    </p>
  );
  return { save, pending, status, setMessage };
}

export function LeadDetail({
  lead,
  backHref,
  statuses = LEAD_STATUSES,
  reveal,
  actions,
}: LeadDetailProps) {
  const status = STATUS_WORDS[lead.status];
  const model = [lead.model, lead.trim].filter(Boolean).join(" · ");
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={backHref}
          className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 items-center rounded-sm text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {copy.back}
        </Link>
        <h2 className="min-w-0 text-lg font-semibold break-words">{lead.name}</h2>
        <Badge tone={status.tone}>{status.label}</Badge>
        <p className="text-admin-ink-muted text-xs">
          {[
            lead.type && TYPE_WORDS[lead.type].label,
            lead.brand,
            lead.model,
            lead.source ? copy.via(lead.source) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-2">
          <Panel title={copy.request}>
            <dl className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
              <Fact label={copy.brand}>
                <Value>{lead.brand}</Value>
              </Fact>
              {model ? (
                <Fact label={copy.model}>
                  <Value>{model}</Value>
                </Fact>
              ) : null}
              {lead.preferredTime ? (
                <Fact label={copy.preferred}>
                  <Value>{lead.preferredTime}</Value>
                </Fact>
              ) : null}
              <Fact label={copy.phone}>
                <ContactValue
                  key={lead.id}
                  label={copy.phone.toLowerCase()}
                  masked={lead.phoneMasked}
                  onReveal={reveal && (() => reveal(lead.id, "phone"))}
                />
              </Fact>
              {lead.emailMasked ? (
                <Fact label={copy.email}>
                  <ContactValue
                    key={lead.id}
                    label={copy.email.toLowerCase()}
                    masked={lead.emailMasked}
                    onReveal={reveal && (() => reveal(lead.id, "email"))}
                  />
                </Fact>
              ) : null}
              {lead.city ? (
                <Fact label={copy.city}>
                  <Value>{lead.city}</Value>
                </Fact>
              ) : null}
              {lead.reference ? (
                <Fact label={copy.reference}>
                  <Value>{lead.reference}</Value>
                </Fact>
              ) : null}
              <Fact label={copy.consent}>
                <Value>
                  {lead.consent
                    ? copy.consentValue(lead.consent.version, shortTime(lead.consent.at))
                    : copy.noConsent}
                </Value>
              </Fact>
            </dl>
          </Panel>
          {lead.answers ? (
            <Panel title={copy.answers}>
              <p className="break-words whitespace-pre-line">
                {lead.answers === "withheld" ? copy.answersWithheld : lead.answers.text}
              </p>
            </Panel>
          ) : null}
          <Panel title={copy.timeline}>
            {lead.timeline.length === 0 ? (
              <p className="text-admin-ink-muted">{copy.noTimeline}</p>
            ) : (
              <ol className="flex flex-col">
                {lead.timeline.map((entry) => (
                  <li
                    key={entry.id}
                    className="border-admin-line flex gap-3 border-b py-2 last:border-b-0"
                  >
                    <time
                      dateTime={entry.at}
                      className="text-admin-ink-muted w-32 shrink-0 text-xs tabular-nums"
                    >
                      {shortTime(entry.at)}
                    </time>
                    <span className="min-w-0 break-words whitespace-pre-line">
                      {entry.text}
                      {entry.who ? (
                        <span className="text-admin-ink-muted"> · {entry.who}</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          {actions ? <NoteForm key={lead.id} lead={lead} actions={actions} /> : null}
        </div>
        <StatusPanel key={lead.id} lead={lead} statuses={statuses} actions={actions} />
      </div>
    </>
  );
}

function NoteForm({ lead, actions }: { lead: LeadDetailView; actions: LeadActions }) {
  const hint = useId();
  const ready = usePageReady();
  // The browser keeps the text, not React: what is typed before the script loads stays.
  const box = useRef<HTMLTextAreaElement>(null);
  const { save, pending, status, setMessage } = useSave();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = box.current?.value.trim();
    if (!text) return setMessage({ ok: false, text: copy.noteEmpty });
    // What was typed stays in the box unless it was saved.
    save(
      () => actions.addNote(lead.id, text),
      { saved: copy.noteSaved, notSaved: copy.noteNotSaved },
      () => {
        if (box.current) box.current.value = "";
      },
    );
  };
  const contacted = () =>
    save(() => actions.setStatus(lead.id, "contacted"), {
      saved: copy.statusSaved(STATUS_WORDS.contacted.label),
      notSaved: copy.statusNotSaved,
    });
  return (
    <Panel title={copy.note}>
      <form method="post" onSubmit={submit} className="flex flex-col items-start gap-2">
        <textarea
          ref={box}
          rows={3}
          maxLength={NOTE_MAX_LENGTH}
          aria-label={copy.note}
          aria-describedby={hint}
          readOnly={pending}
          className="border-fg-muted bg-field text-on-field focus-visible:outline-admin-focus w-full resize-y rounded-md border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <p id={hint} className="text-admin-ink-muted text-xs">
          {copy.noteHint}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            className="min-h-11"
            disabled={!ready || pending}
          >
            {copy.saveNote}
          </Button>
          {lead.status === "new" ? (
            // The design's one-press step for a new lead. It doesn't save the note.
            <Button
              size="sm"
              type="button"
              className="min-h-11"
              disabled={pending}
              onClick={contacted}
            >
              {copy.markContacted}
            </Button>
          ) : null}
        </div>
        {status}
      </form>
    </Panel>
  );
}

function StatusPanel({
  lead,
  statuses,
  actions,
}: {
  lead: LeadDetailView;
  statuses: readonly LeadStatus[];
  actions?: LeadActions;
}) {
  const others = statuses.filter((s) => s !== lead.status);
  const [picked, setPicked] = useState<LeadStatus | null>(null);
  // What was picked, until it is the status itself.
  const next = others.find((s) => s === picked) ?? others[0] ?? lead.status;
  const { save, pending, status } = useSave();
  const change = (to: LeadStatus) =>
    save(() => actions?.setStatus(lead.id, to) ?? Promise.resolve({ ok: false, reason: "" }), {
      saved: copy.statusSaved(STATUS_WORDS[to].label),
      notSaved: copy.statusNotSaved,
    });
  return (
    <Panel title={copy.status}>
      <ul className="flex flex-col gap-2">
        {statuses.map((s) => {
          const current = s === lead.status;
          return (
            <li
              key={s}
              aria-current={current ? "step" : undefined}
              className={`flex items-center gap-2 ${current ? "font-semibold" : "text-admin-ink-muted"}`}
            >
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${current ? "bg-admin-ink" : "bg-admin-line-strong"}`}
              />
              {STATUS_WORDS[s].label}
              {current ? (
                <span className="text-admin-ink-muted font-normal">{copy.current}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {actions ? (
        <div className="flex flex-wrap items-end gap-2">
          <NativeSelect
            label={copy.changeTo}
            showLabel
            value={next}
            onChange={(e) => setPicked(e.target.value as LeadStatus)}
            options={others.map((s) => ({ value: s, label: STATUS_WORDS[s].label }))}
          />
          <Button
            size="sm"
            variant="secondary"
            className="min-h-11"
            disabled={pending}
            onClick={() => change(next)}
          >
            {copy.saveStatus}
          </Button>
        </div>
      ) : null}
      {actions ? status : null}
    </Panel>
  );
}
