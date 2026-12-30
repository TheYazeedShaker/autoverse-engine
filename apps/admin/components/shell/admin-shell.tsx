import { HelpTip } from "@autoverse/ui";
import { cookies } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { areaEntry, shellEntry, type MenuPage } from "../../lib/areas";
import type { StaffMember } from "../../lib/auth/decide";
import { ROLE_LABELS, type StaffArea } from "../../lib/auth/roles";
import { shellCopy } from "../../lib/copy";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import { pagePlaces } from "../../lib/shell/search";
import { initials } from "../../lib/shell/initials";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../../lib/shell/market-choice";
import { shellAreas, shellMarkets, shellPages } from "../../lib/shell/context";
import {
  deploymentEnvironment,
  readSidebarCollapsed,
  SIDEBAR_COOKIE,
} from "../../lib/shell/preferences";
import { AlertBell } from "./alert-bell";
import { CollapseButton } from "./collapse-button";
import { MarketSwitcher } from "./market-switcher";
import { NavDrawer } from "./nav-drawer";
import { PersonMenu } from "./person-menu";
import { Search } from "./search";
import { SidebarNav } from "./sidebar-nav";
import { ThemeToggle } from "./theme-toggle";

// The admin shell (A3b), as the approved design draws it: the dark sidebar, the top bar, and the
// page. Every staff page renders it, after its own guard has let the person in (requireStaff), so the
// shell never decides access: the sidebar shows what the database says the person may open, and each
// page still guards itself.
//
// - Sidebar: 232 px on a desktop (foldable to its icons), icons only on a tablet (768–1023 px), a
//   drawer on a phone.
// - Top bar: the market switcher (D32; "All markets" as text on company-wide pages), the environment,
//   the theme toggle and the person's menu; behind admin_top_bar, the search (in the drawer on a phone) and
//   the alert bell.
// Reads per request, as the person, each with a deadline: the sidebar's areas and the markets. Either
// failing leaves the page working with less (and logs it).

export interface ShellProps {
  staff: StaffMember;
  area: StaffArea | MenuPage;
  children: ReactNode;
}

const SIDEBAR_ID = "admin-sidebar";

export async function AdminShell({ staff, area, children }: ShellProps) {
  const entry = shellEntry(area);
  const store = await cookies();
  const [nav, menuPages, markets, more] = await Promise.all([
    shellAreas(staff),
    shellPages(),
    entry.companyWide ? Promise.resolve(null) : shellMarkets(),
    isFlagEnabled(FLAGS.adminTopBar, ADMIN_DISTINCT_ID),
  ]);
  const pages = more ? pagePlaces(nav.areas, menuPages, shellCopy.search.page) : null;
  const market = readChoice(store.get(MARKET_COOKIE)?.value, staff.userId, markets);
  const collapsed = readSidebarCollapsed(store.get(SIDEBAR_COOKIE)?.value);
  const environment = deploymentEnvironment();
  const [name, short] = [
    shellCopy.environment[environment],
    shellCopy.environmentShort[environment],
  ];
  const navList = (
    <SidebarNav areas={nav.areas} pages={menuPages} current={area} narrowable={false} />
  );

  return (
    <div
      data-shell=""
      data-collapsed={collapsed ? "true" : "false"}
      className="group/shell admin-page flex min-h-screen"
    >
      <a
        href="#main"
        className="bg-admin-panel text-admin-ink focus-visible:outline-admin-focus sr-only rounded-md focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:flex focus:min-h-11 focus:items-center focus:px-4 focus-visible:outline-2"
      >
        {shellCopy.skipToContent}
      </a>
      <aside
        id={SIDEBAR_ID}
        className={[
          "admin-brand-panel sticky top-0 hidden h-screen shrink-0 flex-col md:flex",
          "w-(--av-admin-sidebar-collapsed) lg:w-(--av-admin-sidebar-width)",
          "lg:group-data-[collapsed=true]/shell:w-(--av-admin-sidebar-collapsed)",
        ].join(" ")}
      >
        <div className="border-admin-sidebar-line flex h-(--av-admin-topbar-height) shrink-0 items-center gap-3 border-b px-5 md:max-lg:justify-center md:max-lg:px-0 lg:group-data-[collapsed=true]/shell:justify-center lg:group-data-[collapsed=true]/shell:px-0">
          <span
            aria-hidden="true"
            className="bg-on-admin text-admin-sidebar flex size-7 shrink-0 items-center justify-center rounded-sm text-xs font-bold"
          >
            AV
          </span>
          <span className="flex min-w-0 flex-col md:max-lg:sr-only lg:group-data-[collapsed=true]/shell:sr-only">
            <span className="text-dense font-semibold">{shellCopy.product}</span>
            <span className="text-on-admin-muted text-xs">{shellCopy.productLine}</span>
          </span>
        </div>
        <SidebarNav areas={nav.areas} pages={menuPages} current={area} narrowable />
        <CollapseButton collapsed={collapsed} controls={SIDEBAR_ID} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* On a phone the bell takes the space between the buttons, which have their own inside. */}
        <header
          className={`admin-card border-admin-line sticky top-0 z-30 flex h-(--av-admin-topbar-height) items-center border-b md:gap-3 md:px-6 ${more ? "gap-2 px-3 max-sm:gap-0.5 max-sm:px-2" : "gap-2 px-3"}`}
        >
          <NavDrawer>
            {pages ? <Search pages={pages} inMenu /> : null}
            {navList}
          </NavDrawer>
          {entry.companyWide ? (
            <p className="text-dense flex min-w-0 items-center font-semibold">
              <span className="truncate">{shellCopy.allMarkets}</span>
              <HelpTip label={shellCopy.marketHelp}>{shellCopy.companyWide}</HelpTip>
            </p>
          ) : markets ? (
            <MarketSwitcher markets={markets} value={market} />
          ) : (
            <p className="text-admin-ink-muted text-dense flex min-w-0 items-center">
              <span className="truncate">{shellCopy.allMarkets}</span>
              <HelpTip label={shellCopy.marketHelp}>{shellCopy.marketsUnavailable}</HelpTip>
            </p>
          )}
          <div className="flex-1" />
          {pages ? <Search pages={pages} /> : null}
          <span className="border-admin-line-strong text-admin-ink-muted shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide uppercase max-sm:px-2 max-sm:tracking-normal">
            {short === name ? (
              name
            ) : (
              <>
                <span className="max-sm:sr-only">{name}</span>
                <span aria-hidden="true" className="sm:hidden">
                  {short}
                </span>
              </>
            )}
          </span>
          {more && nav.areas.includes("system") ? (
            <Suspense fallback={<span className="size-11 shrink-0" />}>
              <AlertBell />
            </Suspense>
          ) : null}
          <ThemeToggle />
          <PersonMenu
            name={staff.name}
            role={ROLE_LABELS[staff.role]}
            initials={initials(staff.name)}
          />
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="flex min-w-0 flex-1 flex-col gap-4 px-4 py-5 outline-none [--av-sticky-top:var(--av-admin-topbar-height)] md:px-6"
          data-market={entry.companyWide ? ALL_MARKETS : market}
        >
          <h1 className="text-lg font-semibold">{entry.label}</h1>
          {nav.incomplete ? (
            <p role="status" className="text-admin-warning text-dense">
              {shellCopy.navIncomplete}
            </p>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}

/** An area that a later step builds: one line saying which. */
export function ArrivesIn({ area }: { area: StaffArea }) {
  const entry = areaEntry(area);
  return (
    <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
      {shellCopy.arrivesIn(entry.label, entry.arrivesIn)}
    </p>
  );
}
