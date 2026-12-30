"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@autoverse/ui";
import type { ReactNode } from "react";
import { FormMessage } from "./form-message";

// The dialog a change is made in: Radix Dialog (the focus trap, Escape and the naming are Radix's), centred,
// on the panel colour. It appears at once, like the shell's drawer: no motion to reduce. While a
// request is running it can't be closed, so its answer is never missed. Focus goes back to the button
// that opened it.
export function ActionDialog({
  title,
  description,
  busy,
  confirm = false,
  opener,
  onClose,
  children,
}: {
  title: string;
  description: string;
  busy: boolean;
  /** A question about a consequence: announced as an alert dialog. */
  confirm?: boolean;
  opener: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => (open || busy ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[var(--av-glass-dark)]" />
        <Dialog.Content
          role={confirm ? "alertdialog" : "dialog"}
          onCloseAutoFocus={(event) => {
            if (!opener?.isConnected) return;
            event.preventDefault();
            opener.focus();
          }}
          // A stray click outside never answers a question or throws a filled form away.
          onInteractOutside={(event) => event.preventDefault()}
          // TextField's error is the light theme's status ink: here it is the admin's, which follows the theme.
          className="admin-card border-admin-line fixed [--av-status-error:var(--av-admin-error)] start-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg border p-5 shadow-lg"
        >
          <div className="flex flex-col gap-2">
            <Dialog.Title className="text-base font-semibold break-words">{title}</Dialog.Title>
            <Dialog.Description className="text-admin-ink-muted text-sm">
              {description}
            </Dialog.Description>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * What the action answered, then the way out and the way on. Settled, there is only the way out: a
 * second try could do it twice. Without `onConfirm` the button sends the form it is in.
 */
export function ActionFooter({
  error,
  busy,
  settled,
  label,
  onClose,
  onConfirm,
}: {
  error: string | null;
  busy: boolean;
  settled: boolean;
  label: string;
  onClose: () => void;
  onConfirm?: () => void;
}) {
  return (
    <>
      <FormMessage message={error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={busy}
          onClick={onClose}
        >
          {settled ? "Close" : "Cancel"}
        </Button>
        {settled ? null : (
          <Button
            type={onConfirm ? "button" : "submit"}
            className="min-h-11"
            loading={busy}
            onClick={onConfirm}
          >
            {label}
          </Button>
        )}
      </div>
    </>
  );
}
