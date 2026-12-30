"use client";

import type { ActionResult } from "../lib/action-result";
import { ActionDialog, ActionFooter } from "./action-dialog";
import { useAction } from "./use-action";

// The question before a change: what it is about, what will happen, then the button. A failure stays in
// the dialog, so it is never mistaken for success.
export function ConfirmAction({
  title,
  consequence,
  label,
  unconfirmed,
  action,
  opener,
  onClose,
  onDone,
}: {
  title: string;
  /** What will happen, before it does. */
  consequence: string;
  /** The button that does it. */
  label: string;
  /** Said when the answer never arrived. */
  unconfirmed: string;
  action: () => Promise<ActionResult>;
  opener: HTMLElement | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, error, settled, run } = useAction({ onDone, unconfirmed });
  return (
    <ActionDialog
      confirm
      title={title}
      description={consequence}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <ActionFooter
        error={error}
        busy={busy}
        settled={settled}
        label={label}
        onClose={onClose}
        onConfirm={() => run(action)}
      />
    </ActionDialog>
  );
}
