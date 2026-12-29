"use client";

import * as Collapsible from "@radix-ui/react-collapsible";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../cn";
import { Icon } from "../Icon";

// DisclosureCard — one section of a long admin page that opens and closes (the Catalogue's brands). Its
// header is a heading holding one button (Radix Collapsible: aria-expanded, aria-controls), with the
// section's own links beside the button, never inside it. Closed, its content isn't in the page at all.
//
// Controlled: the page decides what is open, so it can open or close every section at once.

export interface DisclosureCardProps {
  /** The section's name: the heading, and the button's accessible name starts with it. */
  title: string;
  /** A few letters or a mark before the title. Decorative. */
  mark?: ReactNode;
  /** One short line beside the title: "3 cars · 2 trims". */
  summary?: string;
  /** Links about the section, at the end of its header. */
  actions?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}

export function DisclosureCard({
  title,
  mark,
  summary,
  actions,
  open,
  onOpenChange,
  children,
  className,
}: DisclosureCardProps) {
  return (
    <Collapsible.Root open={open} onOpenChange={onOpenChange} asChild>
      <section
        className={cn(
          "border-admin-line bg-admin-panel text-admin-ink text-dense min-w-0 rounded-lg border",
          className,
        )}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
          <h2 className="min-w-0 flex-1 basis-72">
            <Collapsible.Trigger className="focus-visible:outline-admin-focus flex min-h-11 w-full items-center gap-3 rounded-md text-start focus-visible:outline-2 focus-visible:outline-offset-2">
              <Icon
                icon={ChevronRight}
                size="sm"
                className={cn(
                  "shrink-0 transition-transform motion-reduce:transition-none rtl:-scale-x-100",
                  open && "rotate-90 rtl:-rotate-90",
                )}
              />
              {mark ? (
                <span
                  aria-hidden="true"
                  className="bg-admin-well flex size-9 shrink-0 items-center justify-center rounded-md text-xs font-bold"
                >
                  {mark}
                </span>
              ) : null}
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                <span className="text-base font-semibold break-words">{title}</span>{" "}
                {summary ? <span className="text-admin-ink-muted">{summary}</span> : null}
              </span>
            </Collapsible.Trigger>
          </h2>
          {actions ? <div className="flex flex-wrap items-center gap-x-4">{actions}</div> : null}
        </div>
        <Collapsible.Content className="border-admin-line border-t">{children}</Collapsible.Content>
      </section>
    </Collapsible.Root>
  );
}
