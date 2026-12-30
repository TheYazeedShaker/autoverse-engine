import { Icon } from "@autoverse/ui";
import { Link2 } from "lucide-react";
import Link from "next/link";
import type { StaffArea } from "../../lib/auth/roles";
import { AREAS, MENU_PAGES, type MenuPage } from "../../lib/areas";
import { shellCopy } from "../../lib/copy";
import { AREA_ICONS } from "./area-icons";

// The sidebar's links: the areas this person may open (lib/shell/nav.ts), in the table's order, the
// current one marked. Used in the sidebar and in the phone drawer. In the narrow sidebar (tablet, or
// folded on a desktop) the names are visually hidden, never removed, so each link keeps its name.
// Links never prefetch: each admin page is guarded per request, and a prefetch is a request.

export function SidebarNav({
  areas,
  pages,
  current,
  narrowable,
}: {
  areas: readonly StaffArea[];
  /** The pages of the menu that aren't areas and are switched on. */
  pages: readonly MenuPage[];
  current: StaffArea | MenuPage;
  /** In the sidebar (true) the names hide when it is narrow; in the drawer (false) they never do. */
  narrowable: boolean;
}) {
  const shown = AREAS.filter((a) => !a.inside && areas.includes(a.area)).flatMap((a) => [
    { id: a.area as StaffArea | MenuPage, label: a.label, path: a.path, icon: AREA_ICONS[a.area] },
    ...MENU_PAGES.filter(
      (p) => p.after === a.area && pages.includes(p.id) && areas.includes(p.needs),
    ).map((p) => ({ ...p, icon: Link2 })),
  ]);
  return (
    <nav aria-label={shellCopy.nav} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
      <ul className="flex flex-col gap-1">
        {shown.map((entry) => (
          <li key={entry.id}>
            <Link
              href={entry.path}
              prefetch={false}
              title={entry.label}
              aria-current={entry.id === current ? "page" : undefined}
              className={[
                "text-dense flex min-h-11 items-center gap-3 rounded-md px-3",
                narrowable
                  ? "md:max-lg:justify-center lg:group-data-[collapsed=true]/shell:justify-center"
                  : "",
                "text-on-admin-muted hover:bg-admin-sidebar-hover hover:text-on-admin",
                "aria-[current=page]:bg-admin-sidebar-active aria-[current=page]:text-on-admin aria-[current=page]:font-semibold",
                "focus-visible:outline-on-admin focus-visible:outline-2 focus-visible:outline-offset-2",
                "transition-colors motion-reduce:transition-none",
              ].join(" ")}
            >
              <Icon icon={entry.icon} size="sm" className="shrink-0" />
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
