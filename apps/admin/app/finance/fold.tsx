"use client";

import { Icon } from "@autoverse/ui";
import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { count as words } from "../../lib/commercial/words";

/**
 * A list that is closed on a phone until it is asked for, so the page isn't endless there: its name and how
 * many it has are the button. From 768 px it is simply the list.
 */
export function Fold({
  title,
  count,
  startOpen,
  children,
}: {
  title: string;
  count: number;
  startOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <>
      <h2 className="md:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="admin-card border-admin-line text-dense hover:bg-admin-well focus-visible:outline-admin-focus flex min-h-12 w-full items-center gap-2 rounded-lg border px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {title}
          <span className="text-admin-ink-muted tabular-nums">{words(count)}</span>
          <Icon
            icon={ChevronDown}
            size="sm"
            className={`ms-auto shrink-0 ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <div id={id} className={open ? "max-md:mt-3" : "max-md:hidden"}>
        {children}
      </div>
    </>
  );
}
