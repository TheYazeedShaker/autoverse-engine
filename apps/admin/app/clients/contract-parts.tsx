"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { useAction } from "../../components/use-action";
import { Hint, Notice, useDialog } from "../catalogue/markets/parts";
import { changeContract } from "./contract-actions";
import { contractCopy as copy, contractFailure } from "./contract-copy";
import { effectWords, type Effect, type FeatureName } from "./contract-effect";
import type { ContractRequest } from "./contract-request";
import { Small } from "./edit-parts";

// A change to a contract, in two steps: the form, then what the database says it does to the client. Only a yes to
// that saves it, and the yes goes back with it: if the change would do anything else by then, nothing is saved.
// "Cancel" on the second step goes back to the form as it was filled.

export interface DialogProps {
  opener: HTMLElement;
  onClose: () => void;
  onDone: (notice: string) => void;
}
type Dialog = (props: DialogProps) => ReactNode;
const Begin = createContext<(dialog: Dialog, opener: HTMLElement) => void>(() => undefined);

/**
 * A panel whose rows have changes: the dialog and what the last change did are the panel's, because a row can be
 * gone after its change. The dialog keeps what was on the screen when it opened.
 */
export function ChangeArea({ children, footer }: { children?: ReactNode; footer: ReactNode }) {
  const { open, notice, begin, close, done } = useDialog<Dialog>();
  return (
    <Begin.Provider value={begin}>
      {children}
      <div className="border-admin-line flex flex-wrap items-center justify-end gap-3 border-t px-4 py-2">
        <Notice>{notice}</Notice>
        {footer}
      </div>
      {open?.what({ opener: open.opener, onClose: close, onDone: done })}
    </Begin.Provider>
  );
}

/** A button that opens one of the panel's dialogs. */
export function Open({
  name,
  children,
  dialog,
}: {
  name?: string;
  children: string;
  dialog: Dialog;
}) {
  const begin = useContext(Begin);
  return (
    <Small {...(name ? { name } : {})} onClick={(opener) => begin(dialog, opener)}>
      {children}
    </Small>
  );
}

export const RowActions = ({ children }: { children: ReactNode }) => (
  <span className="flex flex-wrap justify-end gap-2 md:justify-start">{children}</span>
);

type Asked = Exclude<ContractRequest, { action: "save_charge" | "remove_charge" }>;
type Charge = Extract<ContractRequest, { action: "save_charge" }>;
/** A change without its yes, or a charge, which never changes what a client can use. */
export type Change =
  | Charge
  | (Asked extends infer R
      ? R extends { action: infer A; input: infer I }
        ? { action: A; input: Omit<I, "preview" | "confirmed"> }
        : never
      : never);

export interface Draft {
  change: Change;
  /** What is asked before it is saved, and its first line, such as the amount. */
  question: string;
  lead?: string | undefined;
}

export function ChangeDialog({
  title,
  description,
  features,
  opener,
  confirmLabel = copy.save,
  submitLabel = copy.next,
  read,
  children,
  done,
  onClose,
  onDone,
}: DialogProps & {
  title: string;
  description: string;
  /** Said on the page once it is saved. */
  done: string;
  /** The names of what a plan includes. */
  features: readonly FeatureName[];
  confirmLabel?: string;
  submitLabel?: string;
  /** The filled form: null when something in it isn't right (its fields say so), "nothing" when it is as it was. */
  read: (form: HTMLFormElement) => Draft | "nothing" | null;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState<{ draft: Draft; effect: Effect } | null>(null);
  const previewed = useRef<{ draft: Draft; effect: Effect; changed: boolean }>(undefined);
  const form = useRef<HTMLFormElement>(null);
  const { busy, error, settled, run } = useAction({
    onDone: () => {
      const got = previewed.current;
      previewed.current = undefined;
      if (!got) onDone(done);
      else if (!got.changed) onDone(copy.nothing);
      else setAsking(got);
    },
    unconfirmed: contractFailure.unconfirmed,
  });

  const send = (draft: Draft, confirmed?: { effect: Effect }) =>
    run(async () => {
      const { change } = draft;
      if (change.action === "save_charge") return changeContract(change);
      const result = await changeContract({
        action: change.action,
        input: {
          ...change.input,
          preview: !confirmed,
          confirmed: confirmed?.effect.confirm ?? null,
        },
      } as ContractRequest);
      if (result.kind === "done" && result.preview)
        previewed.current = { draft, ...result.preview };
      return result;
    });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const draft = read(event.currentTarget);
    if (draft === "nothing") onDone(copy.nothing);
    else if (draft) send(draft);
    // The first field that isn't right, once it says so.
    else
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
  };
  const back = () => {
    setAsking(null);
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>('button[type="submit"]')?.focus(),
    );
  };
  return (
    <ActionDialog
      confirm={asking !== null}
      title={asking?.draft.question ?? title}
      description={asking ? (asking.draft.lead ?? copy.effect.title) : description}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        ref={form}
        className={asking ? "hidden" : "flex flex-col gap-4"}
        method="post"
        onSubmit={submit}
        noValidate
      >
        {children}
        <ActionFooter
          error={asking ? null : error}
          busy={busy}
          settled={settled}
          label={submitLabel}
          onClose={onClose}
        />
      </form>
      {asking ? (
        <Question effect={asking.effect} features={features}>
          <ActionFooter
            error={error}
            busy={busy}
            settled={settled}
            label={confirmLabel}
            onClose={settled ? onClose : back}
            onConfirm={() => send(asking.draft, asking)}
          />
        </Question>
      ) : null}
    </ActionDialog>
  );
}

function Question({
  effect,
  features,
  children,
}: {
  effect: Effect;
  features: readonly FeatureName[];
  children: ReactNode;
}) {
  const at = useRef<HTMLDivElement>(null);
  // The button that was pressed is gone: whoever uses a keyboard goes on here.
  useEffect(() => at.current?.focus(), []);
  const { lines, notes } = effectWords(effect, features);
  const { columns, title } = copy.effect;
  return (
    <div ref={at} tabIndex={-1} className="flex flex-col gap-4 focus-visible:outline-none">
      {lines.length > 0 ? (
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="text-admin-ink-muted text-xs">
              {[columns.what, columns.before, columns.after].map((c) => (
                <th key={c} scope="col" className="py-1 pe-3 text-start font-semibold last:pe-0">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.what} className="border-admin-line border-t align-top">
                <th scope="row" className="py-2 pe-3 text-start font-normal">
                  {l.what}
                </th>
                <td className="text-admin-ink-muted py-2 pe-3">{l.before}</td>
                <td className="py-2 font-semibold">{l.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {notes.map((n) => (
        <Hint key={n}>{n}</Hint>
      ))}
      {children}
    </div>
  );
}

/** A day in a form; "" as null. */
export const dayOf = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
