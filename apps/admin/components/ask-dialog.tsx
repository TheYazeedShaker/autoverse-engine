"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { ActionResult } from "../lib/action-result";
import { ActionDialog, ActionFooter } from "./action-dialog";
import { useAction } from "./use-action";

export interface DialogProps {
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}
/** A question with something to fill in. `check` says what is wrong, or null when it can be sent. */
export function Ask({
  title,
  description,
  label,
  unconfirmed,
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
  /** Said when the answer never arrived. */
  unconfirmed: string;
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
