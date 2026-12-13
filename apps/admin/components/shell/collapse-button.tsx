"use client";

import { Icon } from "@autoverse/ui";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { useState } from "react";
import { shellCopy } from "../../lib/copy";
import { SIDEBAR_COOKIE } from "../../lib/shell/preferences";
import { writePreference } from "./preference-cookie";

// Folds the sidebar to its icons on a desktop (the approved design's Collapse). The shell's root
// carries data-collapsed, which the sidebar's classes read; the cookie keeps it for the next page.
// Only shown from 1024 px: on a tablet the sidebar is always narrow, on a phone it is a drawer.
export function CollapseButton({ collapsed, controls }: { collapsed: boolean; controls: string }) {
  const [isCollapsed, setCollapsed] = useState(collapsed);
  const label = isCollapsed ? shellCopy.expand : shellCopy.collapse;
  return (
    <button
      type="button"
      aria-expanded={!isCollapsed}
      aria-controls={controls}
      title={label}
      onClick={(event) => {
        const next = !isCollapsed;
        setCollapsed(next);
        event.currentTarget
          .closest("[data-shell]")
          ?.setAttribute("data-collapsed", next ? "true" : "false");
        writePreference(SIDEBAR_COOKIE, next ? "collapsed" : "open");
      }}
      className={[
        "border-admin-sidebar-line text-on-admin-muted hover:bg-admin-sidebar-hover hover:text-on-admin",
        "m-3 hidden min-h-11 items-center gap-3 rounded-md border px-3 text-xs lg:flex",
        "lg:group-data-[collapsed=true]/shell:justify-center",
        "focus-visible:outline-on-admin focus-visible:outline-2 focus-visible:outline-offset-2",
        "transition-colors motion-reduce:transition-none",
      ].join(" ")}
    >
      <Icon icon={isCollapsed ? ChevronsRight : ChevronsLeft} size="sm" className="shrink-0" />
      <span className="lg:group-data-[collapsed=true]/shell:sr-only">{label}</span>
    </button>
  );
}
