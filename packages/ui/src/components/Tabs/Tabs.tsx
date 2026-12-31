import type { AnchorHTMLAttributes, ComponentType, ReactNode } from "react";
import { cn } from "../../cn";
import { TabRow } from "./TabRow";

// Tabs — the parts of one admin page, as the approved Brands design draws them (an underlined row).
// The tab is in the URL (A3b): each tab is a link to its own address (`?tab=…` or a path), so a tab
// can be shared, reloaded and reached with Back. Because they navigate, they are a labelled nav of
// links with aria-current="page" on the open one, not an ARIA tablist (which switches panels in
// place). They stay on one line; where they don't fit, the row scrolls sideways by itself (TabRow).
//
// The page reads its tab from the URL with pickTab(), and renders that tab's content itself. Pass the
// framework's link (Next's Link) as `link` so moving between tabs stays in the app.

export interface TabItem {
  id: string;
  label: ReactNode;
  href: string;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export interface TabsProps {
  /** What the tabs are, e.g. "Brand sections": the nav's accessible name. */
  label: string;
  tabs: readonly TabItem[];
  /** The open tab's id (from the URL: pickTab). */
  current: string;
  /** The link component, e.g. Next's Link. Default: a plain <a>. */
  link?: ComponentType<LinkProps>;
  className?: string;
}

export function Tabs({ label, tabs, current, link: Link = PlainLink, className }: TabsProps) {
  return (
    <nav aria-label={label} className={cn("border-admin-line min-w-0 border-b", className)}>
      {/* The open tab's line covers the row's own. */}
      <div className="-mb-px">
        <TabRow className="gap-x-6">
          {tabs.map((tab) => (
            <li key={tab.id} className="flex">
              <Link
                href={tab.href}
                aria-current={tab.id === current ? "page" : undefined}
                className={cn(
                  "text-dense text-admin-ink-muted hover:text-admin-ink flex min-h-11 items-center border-b-2 border-transparent",
                  "aria-[current=page]:border-admin-ink aria-[current=page]:text-admin-ink aria-[current=page]:font-semibold",
                  "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
                  "transition-colors motion-reduce:transition-none",
                )}
              >
                {tab.label}
              </Link>
            </li>
          ))}
        </TabRow>
      </div>
    </nav>
  );
}

function PlainLink(props: LinkProps) {
  return <a {...props} />;
}

/**
 * The open tab from the URL's value (e.g. searchParams.tab): a known id, else the first tab. Never
 * trusts the URL beyond picking one of the page's own ids.
 */
export function pickTab(value: unknown, ids: readonly string[], fallback = ids[0]): string {
  if (typeof value === "string" && ids.includes(value)) return value;
  if (fallback === undefined) throw new Error("pickTab needs at least one tab id");
  return fallback;
}
