"use client";

import { Icon } from "@autoverse/ui";
import { Link2, type LucideIcon } from "lucide-react";
import type { StaffArea } from "../../lib/auth/roles";
import { menuEntries, type MenuPage } from "../../lib/areas";
import { shellCopy } from "../../lib/copy";
import Link from "../link";
import { AREA_ICONS } from "./area-icons";
import { useWhereabouts } from "./going";

const ICONS = { ...AREA_ICONS, links: Link2 } satisfies Record<StaffArea | MenuPage, LucideIcon>;

// The sidebar's links: the areas this person may open (lib/shell/nav.ts), in the table's order, the
// current one marked, and the one that was pressed from that moment on. Used in the sidebar and in the phone drawer. In the narrow sidebar (tablet, or
// folded on a desktop) the names are visually hidden, never removed, so each link keeps its name.
// Links never prefetch: each admin page is guarded per request, and a prefetch is a request.

export function SidebarNav({
  areas,
  pages,
  narrowable,
}: {
  areas: readonly StaffArea[];
  /** The pages of the menu that aren't areas and are switched on. */
  pages: readonly MenuPage[];
  /** In the sidebar (true) the names hide when it is narrow; in the drawer (false) they never do. */
  narrowable: boolean;
}) {
  const { here, next } = useWhereabouts();
  const shown = menuEntries(areas, pages);
  return (
    <nav aria-label={shellCopy.nav} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
      <ul className="flex flex-col gap-1">
        {shown.map((entry) => (
          <li key={entry.id}>
            <Link
              href={entry.path}
              title={entry.label}
              aria-current={!next && entry.id === here?.id ? "page" : undefined}
              data-next={entry.id === next?.id ? "" : undefined}
              className={[
                "text-dense flex min-h-11 items-center gap-3 rounded-md px-3",
                narrowable
                  ? "md:max-lg:justify-center lg:group-data-[collapsed=true]/shell:justify-center"
                  : "",
                "text-on-admin-muted hover:bg-admin-sidebar-hover hover:text-on-admin",
                "data-next:bg-admin-sidebar-active data-next:text-on-admin",
                "aria-[current=page]:bg-admin-sidebar-active aria-[current=page]:text-on-admin aria-[current=page]:font-semibold",
                "focus-visible:outline-on-admin focus-visible:outline-2 focus-visible:outline-offset-2",
                "transition-colors motion-reduce:transition-none",
              ].join(" ")}
            >
              <Icon icon={ICONS[entry.id]} size="sm" className="shrink-0" />
              <span
                className={
                  narrowable
                    ? "truncate md:max-lg:sr-only lg:group-data-[collapsed=true]/shell:sr-only"
                    : "truncate"
                }
              >
                {entry.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
