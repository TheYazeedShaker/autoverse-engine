"use client";

import { HelpTip } from "@autoverse/ui";
import { shellCopy } from "../../lib/copy";
import type { Market } from "../../lib/shell/markets";
import { useWhereabouts } from "./going";
import { MarketSwitcher } from "./market-switcher";

/** The market in the top bar (D32): the switcher, or "All markets" as words on a page about the company. */
export function MarketPlace({
  markets,
  value,
}: {
  markets: readonly Market[] | null;
  value: string;
}) {
  const { here, next } = useWhereabouts();
  if ((next ?? here)?.companyWide)
    return (
      <p className="text-dense flex min-w-0 items-center font-semibold">
        <span className="truncate">{shellCopy.allMarkets}</span>
        <HelpTip label={shellCopy.marketHelp}>{shellCopy.companyWide}</HelpTip>
      </p>
    );
  if (markets) return <MarketSwitcher markets={markets} value={value} />;
  return (
    <p className="text-admin-ink-muted text-dense flex min-w-0 items-center">
      <span className="truncate">{shellCopy.allMarkets}</span>
      <HelpTip label={shellCopy.marketHelp}>{shellCopy.marketsUnavailable}</HelpTip>
    </p>
  );
}
