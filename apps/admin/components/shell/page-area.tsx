"use client";

import type { ReactNode } from "react";
import { shellCopy } from "../../lib/copy";
import { ALL_MARKETS } from "../../lib/shell/market-choice";
import { shapeOf } from "../../lib/shell/shapes";
import { AreaSkeleton } from "./area-skeleton";
import { useWhereabouts } from "./going";

/** The line under the top bar while something was asked for and isn't here yet. */
export function GoingLine() {
  const { busy } = useWhereabouts();
  return busy ? (
    <span
      aria-hidden="true"
      data-going-line=""
      className="bg-admin-ink absolute inset-x-0 bottom-0 h-0.5 animate-pulse motion-reduce:animate-none"
    />
  ) : null;
}

/**
 * The page's part of the shell: its name and its content. On the way to another area, that area's name and
 * shape are here at once; this page stays underneath, hidden, until the new one replaces it. On the way to
 * the same page again (a tab, a filter, a period), the page stays and says it is busy.
 */
export function PageArea({
  market,
  incomplete,
  children,
}: {
  market: string;
  incomplete: boolean;
  children: ReactNode;
}) {
  const { here, next, params, busy } = useWhereabouts();
  const shown = next ?? here;
  return (
    <main
      id="main"
      tabIndex={-1}
      aria-busy={busy}
      className="flex min-w-0 flex-1 flex-col gap-4 px-4 py-5 outline-none [--av-sticky-top:var(--av-admin-topbar-height)] md:px-6"
      data-market={here?.companyWide ? ALL_MARKETS : market}
    >
      {shown ? <h1 className="text-lg font-semibold">{shown.label}</h1> : null}
      {incomplete ? (
        <p role="status" className="text-admin-warning text-dense">
          {shellCopy.navIncomplete}
        </p>
      ) : null}
      {next ? <AreaSkeleton area={next.area} parts={shapeOf(next.area, params)} /> : null}
      <div
        hidden={next !== undefined}
        className={`min-w-0 flex-1 flex-col gap-4 ${next ? "" : "flex"} ${busy ? "opacity-60" : ""}`}
      >
        {children}
      </div>
      <p role="status" className="sr-only">
        {busy && !next ? shellCopy.busy : ""}
      </p>
    </main>
  );
}
