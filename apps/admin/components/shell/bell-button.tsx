"use client";

import { Icon } from "@autoverse/ui";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { shellCopy } from "../../lib/copy";

const copy = shellCopy.bell;

/** The bell and its panel: a Radix Dialog that isn't modal, so the page stays usable while it is open. */
export function BellButton({
  count,
  urgent,
  children,
}: {
  /** Not read yet, in words ("3", "50+"); null when there are none. */
  count: string | null;
  urgent: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root modal={false} open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus relative flex size-11 shrink-0 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2">
        <Icon icon={Bell} size="md" />
        <span className="sr-only">{copy.button(count)}</span>
        {count ? (
          <span
            aria-hidden="true"
            className={`absolute end-0 top-0.5 min-w-5 rounded-full px-1 text-center text-xs font-semibold tabular-nums ${urgent ? "bg-admin-error-bg text-admin-error" : "bg-admin-warning-bg text-admin-warning"}`}
          >
            {count}
          </span>
        ) : null}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onClickCapture={(e) => {
            // A link inside the admin leads to another page; the panel isn't part of it.
            if ((e.target as Element).closest("a:not([target])")) setOpen(false);
          }}
          className="border-admin-line bg-admin-panel text-admin-ink text-dense fixed end-3 top-[calc(var(--av-admin-topbar-height)+0.25rem)] z-40 flex max-h-[calc(100dvh-var(--av-admin-topbar-height)-1rem)] w-96 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-lg border shadow-md md:end-6"
        >
          <div className="border-admin-line flex min-h-11 items-center justify-between border-b ps-4 pe-1">
            <Dialog.Title className="font-semibold">{copy.title}</Dialog.Title>
            <Dialog.Close className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex size-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2">
              <Icon icon={X} size="sm" label={copy.close} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
