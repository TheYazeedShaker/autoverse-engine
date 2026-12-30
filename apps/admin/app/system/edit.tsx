"use client";

import { Button, Checkbox, DenseTable, TextField, type DenseColumn } from "@autoverse/ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { ConfirmAction } from "../../components/confirm-action";
import { useAction } from "../../components/use-action";
import { Hint, Notice, useDialog } from "../catalogue/markets/parts";
import { NativeSelect } from "../leads/inbox/native-select";
import { changeSystem } from "./actions";
import type { SystemRequest } from "./contract";
import { systemCopy } from "./copy";
import { COUNTRY_CODES } from "./countries";
import { editCopy, systemFailure } from "./edit-copy";
import {
  EMAIL,
  type ClientRow,
  type ProblemLine,
  type QuestionLine,
  type RecipientRow,
} from "./rows";
import { CountriesTable, RecipientsTable } from "./tables";
import { countryName } from "./words";

// The System page's forms, each beside what it changes. Every change is one action (actions.ts); a dialog says
// what will happen first, and an answer nobody could read is said so, never tried again by itself.

const KINDS = Object.entries(systemCopy.emails.names);
const MOST_COUNTRIES = 30;
const unconfirmed = systemFailure.unconfirmed;
const change = (request: SystemRequest) => () => changeSystem(request);

/** A checkbox whose words are 44 px high, so a thumb finds it. */
const TALL = "[&_button]:mt-3 [&_label]:flex-1 [&_label]:py-2.75";

type Opened<T> = { what: T; opener: HTMLElement };

function Small({
  name,
  onClick,
  children,
  loading,
}: {
  /** What it is about, for whoever hears only the button. */
  name: string;
  onClick: (opener: HTMLElement) => void;
  children: string;
  loading?: boolean;
}) {
  return (
    <Button
      size="sm"
      variant="secondary"
      className="min-h-11"
      aria-label={name}
      loading={loading}
      onClick={(e) => onClick(e.currentTarget)}
    >
      {children}
    </Button>
  );
}

// ---- Who gets alert emails: the owner's -------------------------------------------------------------------

export function Recipients({ rows }: { rows: RecipientRow[] }) {
  const copy = editCopy.people;
  const dialog = useDialog<RecipientRow | null>();
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Notice>{dialog.notice}</Notice>
        <Button
          size="sm"
          className="ms-auto min-h-11"
          onClick={(e) => dialog.begin(null, e.currentTarget)}
        >
          {copy.add}
        </Button>
      </div>
      <RecipientsTable
        rows={rows}
        edit={(row) => (
          <Small name={copy.editName(row.address)} onClick={(o) => dialog.begin(row, o)}>
            {copy.edit}
          </Small>
        )}
      />
      {dialog.open ? (
        <RecipientForm
          open={dialog.open}
          taken={rows.map((r) => r.address)}
          onClose={dialog.close}
          onDone={dialog.done}
        />
      ) : null}
    </>
  );
}

function RecipientForm({
  open: { what: row, opener },
  taken,
  onClose,
  onDone,
}: {
  open: Opened<RecipientRow | null>;
  taken: readonly string[];
  onClose: () => void;
  onDone: (notice: string) => void;
}) {
  const copy = editCopy.people;
  const [on, setOn] = useState(row?.on ?? true);
  const [some, setSome] = useState(Boolean(row?.kinds));
  const [kinds, setKinds] = useState<string[]>(
    row?.kinds?.filter((k) => Object.hasOwn(systemCopy.emails.names, k)) ?? [],
  );
  const [errors, setErrors] = useState<{ address?: string; kinds?: string }>({});
  const [removing, setRemoving] = useState(false);
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(row ? copy.done.saved : copy.done.added),
    unconfirmed,
  });
  const expected = row && { on: row.on, kinds: row.kinds };

  if (row && expected && removing)
    return (
      <ConfirmAction
        title={copy.removeTitle}
        consequence={copy.removeConsequence(row.address)}
        label={copy.remove}
        unconfirmed={unconfirmed}
        opener={opener}
        action={change({
          action: "remove_alert_recipient",
          input: { address: row.address, expected },
        })}
        onClose={onClose}
        onDone={() => onDone(copy.done.removed)}
      />
    );

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const address =
      row?.address ??
      String(new FormData(form).get("address") ?? "")
        .trim()
        .toLowerCase();
    const found: typeof errors = {};
    if (!EMAIL.test(address) || address.length > 320) found.address = copy.badAddress;
    else if (!row && taken.includes(address)) found.address = copy.there;
    if (some && kinds.length === 0) found.kinds = copy.chooseOne;
    setErrors(found);
    if (found.address) (form.elements.namedItem("address") as HTMLElement | null)?.focus();
    if (found.address || found.kinds) return;
    run(
      change({
        action: "save_alert_recipient",
        input: { address, on, kinds: some ? kinds : null, expected },
      }),
    );
  };
  return (
    <ActionDialog
      title={row ? copy.editTitle : copy.addTitle}
      description={row ? row.address : copy.description}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" method="post" onSubmit={submit} noValidate>
        {row ? null : (
          <TextField
            label={copy.address}
            name="address"
            type="email"
            autoComplete="off"
            aria-required
            error={errors.address}
          />
        )}
        <Checkbox className={TALL} label={copy.on} checked={on} onCheckedChange={setOn} />
        {row?.state === "left" && on ? <Hint>{copy.left}</Hint> : null}
        <NativeSelect
          showLabel
          label={copy.about}
          value={some ? "some" : "every"}
          onChange={(e) => setSome(e.target.value === "some")}
          options={[
            { value: "every", label: copy.every },
            { value: "some", label: copy.some },
          ]}
        />
        {some ? (
          <fieldset className="flex flex-col">
            <legend className="sr-only">{copy.some}</legend>
            {KINDS.map(([kind, name]) => (
              <Checkbox
                key={kind}
                className={TALL}
                label={name}
                checked={kinds.includes(kind)}
                onCheckedChange={(checked) =>
                  setKinds((all) => (checked ? [...all, kind] : all.filter((k) => k !== kind)))
                }
              />
            ))}
            {errors.kinds ? (
              <p role="alert" className="text-admin-error text-xs">
                {errors.kinds}
              </p>
            ) : null}
          </fieldset>
        ) : null}
        {row ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-11 self-start"
            disabled={busy || settled}
            onClick={() => setRemoving(true)}
          >
            {copy.remove}
          </Button>
        ) : null}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={row ? copy.save : copy.add}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

// ---- What sends an email, and the pause -------------------------------------------------------------------

/** One kind: whether it sends an email at all, and the button that turns it. */
export function KindSwitch({ kind, on }: { kind: string; on: boolean }) {
  const { kinds: copy } = editCopy;
  const words = systemCopy.emails;
  const { busy, error, settled, run } = useAction({ onDone: () => {}, unconfirmed });
  const label = on ? copy.off : copy.on;
  return (
    <span className="flex max-w-60 shrink-0 flex-col items-end">
      <span className="flex items-center gap-3">
        <span className={on ? "font-semibold" : "text-admin-ink-muted"}>
          {on ? words.states.on : words.states.off}
        </span>
        {settled ? null : (
          <Small
            name={copy.name(label, words.names[kind] ?? kind)}
            loading={busy}
            onClick={() =>
              run(change({ action: "set_alert_kind", input: { kind, on: !on, expected_on: on } }))
            }
          >
            {label}
          </Small>
        )}
      </span>
      {error ? (
        <span role="alert" className="text-admin-error text-xs">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export function Pause({
  paused,
  until,
  today,
}: {
  paused: boolean;
  until: string | null;
  /** The first day that can be chosen: the server counts days in UTC. */
  today: string;
}) {
  const copy = editCopy.pause;
  const dialog = useDialog<"pause" | "resume">();
  const expected = { expected_paused: paused, expected_until: paused ? until : null };
  return (
    <>
      <Notice>{dialog.notice}</Notice>
      <span className="flex flex-wrap gap-2">
        {paused ? (
          <Small name={copy.resume} onClick={(o) => dialog.begin("resume", o)}>
            {copy.resume}
          </Small>
        ) : null}
        <Small name={paused ? copy.change : copy.pause} onClick={(o) => dialog.begin("pause", o)}>
          {paused ? copy.change : copy.pause}
        </Small>
      </span>
      {dialog.open?.what === "resume" ? (
        <ConfirmAction
          title={copy.resumeTitle}
          consequence={copy.resumeConsequence}
          label={copy.resume}
          unconfirmed={unconfirmed}
          opener={dialog.open.opener}
          action={change({
            action: "pause_alert_emails",
            input: { paused: false, until: null, ...expected },
          })}
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done.resumed)}
        />
      ) : dialog.open ? (
        <PauseForm
          until={paused ? until : null}
          today={today}
          opener={dialog.open.opener}
          save={(day) =>
            change({
              action: "pause_alert_emails",
              input: { paused: true, until: day, ...expected },
            })
          }
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done.paused)}
        />
      ) : null}
    </>
  );
}

const yearAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 366 * 86_400_000).toISOString().slice(0, 10);

function PauseForm({
  until,
  today,
  opener,
  save,
  onClose,
  onDone,
}: {
  until: string | null;
  today: string;
  opener: HTMLElement;
  save: (until: string | null) => ReturnType<typeof change>;
  onClose: () => void;
  onDone: () => void;
}) {
  const copy = editCopy.pause;
  const [bad, setBad] = useState<string>();
  const { busy, error, settled, run } = useAction({ onDone, unconfirmed });
  const last = yearAfter(today);
  return (
    <ActionDialog
      title={copy.title}
      description={copy.description}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const field = event.currentTarget.elements.namedItem("until") as HTMLInputElement;
          // A date that isn't whole reads as "", which would be a pause with no end.
          const wrong =
            field.validity.badInput || (field.value && (field.value < today || field.value > last));
          setBad(wrong ? copy.badDay : undefined);
          if (wrong) field.focus();
          else run(save(field.value || null));
        }}
      >
        <TextField
          label={copy.until}
          name="until"
          type="date"
          min={today}
          max={last}
          defaultValue={until ?? ""}
          hint={copy.untilHint}
          error={bad}
        />
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={copy.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

// ---- Unusual activity: the owner's ------------------------------------------------------------------------

type Answering = { act: "solve" | "away"; rows: ProblemLine[] };

export function Problems({ open, away }: { open: ProblemLine[]; away: ProblemLine[] | null }) {
  const copy = editCopy.problems;
  const dialog = useDialog<Answering>();
  const asked = dialog.open?.what;
  const many = asked?.rows.length ?? 0;
  const columns = (act: (row: ProblemLine) => ReactNode): DenseColumn<ProblemLine>[] => [
    {
      key: "what",
      header: copy.what,
      cell: (r) => <span className="font-semibold break-words">{r.label}</span>,
    },
    { key: "since", header: copy.since, cell: (r) => r.since },
    { key: "act", header: copy.act, cell: act },
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Notice>{dialog.notice}</Notice>
        {open.length > 1 ? (
          <span className="ms-auto">
            <Small
              name={copy.awayAll(open.length)}
              onClick={(o) => dialog.begin({ act: "away", rows: open }, o)}
            >
              {copy.awayAll(open.length)}
            </Small>
          </span>
        ) : null}
      </div>
      <DenseTable
        title={copy.title}
        rows={open}
        rowKey={(r) => String(r.id)}
        pageSize={5}
        empty={copy.none}
        columns={columns((r) => (
          <span className="flex flex-wrap gap-2">
            <Small
              name={copy.nameOf(copy.solve, r.label)}
              onClick={(o) => dialog.begin({ act: "solve", rows: [r] }, o)}
            >
              {copy.solve}
            </Small>
            <Small
              name={copy.nameOf(copy.away, r.label)}
              onClick={(o) => dialog.begin({ act: "away", rows: [r] }, o)}
            >
              {copy.away}
            </Small>
          </span>
        ))}
      />
      {away && away.length > 0 ? (
        <DenseTable
          title={copy.backTitle}
          empty={copy.none}
          rows={away}
          rowKey={(r) => String(r.id)}
          pageSize={5}
          columns={columns((r) => (
            <BringBack row={r} onDone={() => dialog.done(copy.done.back)} />
          ))}
        />
      ) : null}
      {dialog.open && asked ? (
        <ConfirmAction
          title={asked.act === "solve" ? copy.solveTitle : copy.awayTitle(many)}
          consequence={
            asked.act === "solve"
              ? `${asked.rows[0]!.label}. ${copy.solveConsequence}`
              : copy.awayConsequence(many)
          }
          label={asked.act === "solve" ? copy.solve : copy.away}
          unconfirmed={unconfirmed}
          opener={dialog.open.opener}
          action={
            asked.act === "solve"
              ? change({ action: "solve_problem", input: { id: asked.rows[0]!.id } })
              : change({
                  action: "put_away_problems",
                  input: { ids: asked.rows.map((r) => r.id) },
                })
          }
          onClose={dialog.close}
          onDone={() => dialog.done(asked.act === "solve" ? copy.done.solved : copy.done.away)}
        />
      ) : null}
    </>
  );
}

function BringBack({ row, onDone }: { row: ProblemLine; onDone: () => void }) {
  const copy = editCopy.problems;
  const { busy, error, settled, run } = useAction({ onDone, unconfirmed });
  return (
    <span className="flex flex-col items-start gap-1">
      {settled ? null : (
        <Small
          name={copy.nameOf(copy.back, row.label)}
          loading={busy}
          onClick={() => run(change({ action: "bring_back_problems", input: { ids: [row.id] } }))}
        >
          {copy.back}
        </Small>
      )}
      {error ? (
        <span role="alert" className="text-admin-error text-xs">
          {error}
        </span>
      ) : null}
    </span>
  );
}

// ---- N-Gen's sign-ins -------------------------------------------------------------------------------------

export function Questions({ rows }: { rows: QuestionLine[] }) {
  const copy = editCopy.nGen;
  const dialog = useDialog<{ act: "fine" | "signOut"; q: QuestionLine }>();
  const asked = dialog.open?.what;
  const out = asked?.act === "signOut";
  return (
    <>
      <Notice>{dialog.notice}</Notice>
      <ul className="flex flex-col">
        {rows.map((q) => (
          <li
            key={q.key}
            className="border-admin-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t py-2"
          >
            <span className="flex min-w-0 flex-1 basis-60 flex-col">
              <span className="font-semibold wrap-anywhere">{q.label}</span>
              <span className="text-admin-ink-muted text-xs">{q.note}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Small
                name={`${copy.fine}: ${q.label}`}
                onClick={(o) => dialog.begin({ act: "fine", q }, o)}
              >
                {copy.fine}
              </Small>
              {q.signOut ? (
                <Small
                  name={`${copy.signOut}: ${q.label}`}
                  onClick={(o) => dialog.begin({ act: "signOut", q }, o)}
                >
                  {copy.signOut}
                </Small>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {dialog.open && asked ? (
        <ConfirmAction
          title={out ? copy.signOutTitle : copy.fineTitle}
          consequence={`${asked.q.label}. ${out ? copy.signOutConsequence : copy.fineConsequence}`}
          label={out ? copy.signOut : copy.fine}
          unconfirmed={unconfirmed}
          opener={dialog.open.opener}
          action={change(
            out
              ? {
                  action: "sign_out_ngen_person",
                  input: { at: asked.q.ask.at, country: asked.q.ask.country! },
                }
              : { action: "mark_ngen_sign_in_fine", input: asked.q.ask },
          )}
          onClose={dialog.close}
          onDone={() => dialog.done(out ? copy.done.signedOut : copy.done.fine)}
        />
      ) : null}
    </>
  );
}

export function Countries({ rows }: { rows: ClientRow[] }) {
  const copy = editCopy.nGen;
  const dialog = useDialog<ClientRow>();
  return (
    <>
      <Notice>{dialog.notice}</Notice>
      <CountriesTable
        rows={rows}
        edit={(row) => (
          <Small name={copy.countriesName(row.name)} onClick={(o) => dialog.begin(row, o)}>
            {copy.countries}
          </Small>
        )}
      />
      {dialog.open ? (
        <CountriesForm
          open={dialog.open}
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done.countries)}
        />
      ) : null}
    </>
  );
}

function CountriesForm({
  open: { what: client, opener },
  onClose,
  onDone,
}: {
  open: Opened<ClientRow>;
  onClose: () => void;
  onDone: () => void;
}) {
  const copy = editCopy.nGen;
  const [chosen, setChosen] = useState<readonly string[]>(client.codes);
  const { busy, error, settled, run } = useAction({ onDone, unconfirmed });
  const rest = COUNTRY_CODES.filter((c) => !chosen.includes(c))
    .map((value) => ({ value, label: countryName(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
  return (
    <ActionDialog
      title={copy.countriesTitle(client.name)}
      description={copy.countriesDescription}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          run(
            change({
              action: "set_ngen_countries",
              input: {
                organisation_id: client.id,
                countries: [...chosen],
                expected: client.codes,
              },
            }),
          );
        }}
      >
        {chosen.length === 0 ? <p className="font-semibold">{copy.none}</p> : null}
        <ul className="flex flex-wrap gap-2 empty:hidden">
          {chosen.map((code) => (
            <li key={code}>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-11"
                aria-label={copy.drop(countryName(code))}
                onClick={() => setChosen((all) => all.filter((c) => c !== code))}
              >
                {countryName(code)} <span aria-hidden="true">×</span>
              </Button>
            </li>
          ))}
        </ul>
        {chosen.length >= MOST_COUNTRIES ? (
          <Hint>{copy.most}</Hint>
        ) : (
          <NativeSelect
            showLabel
            label={copy.add}
            value=""
            onChange={(e) => {
              const code = e.target.value;
              if (code) setChosen((all) => [...all, code]);
            }}
            options={[{ value: "", label: copy.choose }, ...rest]}
          />
        )}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={copy.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
