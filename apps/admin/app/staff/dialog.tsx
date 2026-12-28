"use client";

import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

// The Users page's dialog: Radix Dialog (the focus trap, Escape and the naming are Radix's), centred,
// on the panel colour. It appears at once, like the shell's drawer: no motion to reduce. While a
// request is running it can't be closed, so its answer is never missed. Focus goes back to the button
// that opened it.
export function UsersDialog({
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
