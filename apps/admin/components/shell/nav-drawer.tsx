"use client";

import { breakpoints } from "@autoverse/tokens";
import { Icon } from "@autoverse/ui";
import * as Dialog from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { shellCopy } from "../../lib/copy";

// The sidebar on a phone (below 768 px): a drawer from the menu button (Radix Dialog: the focus trap,
// Escape and the return of focus are Radix's). It holds the same links as the sidebar, and closes
// when one is followed. It appears at once: no motion to reduce. From md the sidebar shows instead
// and the drawer is hidden, so it closes when the screen grows past md (a phone turned to
// landscape): a hidden modal dialog would leave the page inert behind it.
export function NavDrawer({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || typeof window === "undefined" || !window.matchMedia) return;
    const wide = window.matchMedia(`(min-width: ${breakpoints.md}px)`);
    const onChange = () => {
      if (wide.matches) setOpen(false);
    };
    onChange();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [open]);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className={[
          "text-admin-ink-muted hover:text-admin-ink flex size-11 shrink-0 items-center justify-center rounded-md md:hidden",
          "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
          "transition-colors motion-reduce:transition-none",
        ].join(" ")}
      >
        <Icon icon={Menu} size="md" label={shellCopy.openMenu} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[var(--av-glass-dark)] md:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          // On the way up, after the link's own handler: closed before it, the browser would load the whole
          // page instead of moving to it.
          onClick={(event) => {
            if ((event.target as Element).closest("a")) setOpen(false);
          }}
          className="admin-brand-panel fixed inset-y-0 left-0 z-50 flex w-(--av-admin-sidebar-width) max-w-[85vw] flex-col md:hidden"
        >
          <div className="border-admin-sidebar-line flex h-(--av-admin-topbar-height) shrink-0 items-center justify-between border-b ps-4 pe-2">
            <Dialog.Title className="text-dense font-semibold">{shellCopy.product}</Dialog.Title>
            <Dialog.Close className="text-on-admin-muted hover:text-on-admin focus-visible:outline-on-admin flex size-11 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none">
              <Icon icon={X} size="md" label={shellCopy.closeMenu} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
