"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { Info } from "lucide-react";
import { useState } from "react";
import { cn } from "../../cn";
import { Icon } from "../Icon";

// HelpTip — help in a tooltip, never a paragraph (the admin's page rules). A 44 px info button whose
// tooltip opens on hover and keyboard focus (Radix Tooltip: the ARIA, the timing and Escape are
// Radix's), and on a tap too, because a touch screen has no hover. The help text is the tooltip's
// content, which Radix links to the button as its description while it is open.
//
// Reads the contextual pair (--av-fg / --av-fg-muted / --av-bg), so it is right on any surface; the
// tooltip itself is drawn inverted (ink on the page colour), like a primary button.

export interface HelpTipProps {
  /** What the button is about, e.g. "About Leads today": its accessible name. */
  label: string;
  /** The help itself: one or two short sentences. */
  children: string;
  className?: string;
}

export function HelpTip({ label, children, className }: HelpTipProps) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip.Provider delayDuration={300}>
      <Tooltip.Root open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            aria-label={label}
            onClick={() => setOpen(true)}
            className={cn(
              "text-fg-muted hover:text-fg inline-flex size-11 shrink-0 items-center justify-center rounded-md",
              "focus-visible:outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2",
              "transition-colors motion-reduce:transition-none",
              className,
            )}
          >
            <Icon icon={Info} size="sm" />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={4}
            collisionPadding={8}
            className="bg-fg text-bg z-50 max-w-72 rounded-md px-3 py-2 text-xs leading-snug shadow-md"
          >
            {children}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
