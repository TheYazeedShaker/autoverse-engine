"use client";

import { Icon } from "@autoverse/ui";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { chooseMarket } from "../../app/actions/market";
import { shellCopy } from "../../lib/copy";
import { ALL_MARKETS } from "../../lib/shell/market-choice";
import type { Market } from "../../lib/shell/markets";
import { useGoing } from "./going";

// The market switcher (D32): one choice for the whole admin, in the top bar. A Radix DropdownMenu
// with one radio group (the menu semantics, keyboard and focus are Radix's), not modal: the page is
// never hidden from assistive technology while it is open. The button's name is its own text
// ("Market: All markets"), so what is read is what is shown. A choice goes to the server action,
// which checks it and keeps it in the person's cookie; the page then renders again for that market.
// The new value shows at once while that happens. The button is never disabled meanwhile: Radix
// returns focus to it when the menu closes, and a disabled button can't take it. A choice that isn't
// kept (refused, or the network failed) puts the old value back and says so; it never takes the page
// down.
export function MarketSwitcher({ markets, value }: { markets: readonly Market[]; value: string }) {
  const [pending, startTransition] = useTransition();
  useGoing(pending, null);
  const [shown, setShown] = useOptimistic(value);
  const [notSaved, setNotSaved] = useState(false);
  const options = [{ code: ALL_MARKETS, name: shellCopy.allMarkets }, ...markets];
  const label = options.find((m) => m.code === shown)?.name ?? shellCopy.allMarkets;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Menu.Root modal={false}>
        <Menu.Trigger
          aria-busy={pending}
          className={[
            "border-admin-line-strong text-admin-ink bg-admin-panel hover:bg-admin-well",
            "text-dense flex min-h-11 min-w-0 items-center gap-2 rounded-md border px-3 font-semibold max-sm:px-2",
            "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
            "transition-colors motion-reduce:transition-none aria-busy:opacity-70",
          ].join(" ")}
        >
          <span className="sr-only">{shellCopy.market}: </span>
          <span className="truncate">{label}</span>
          <Icon
            icon={ChevronDown}
            size="sm"
            className="text-admin-ink-muted shrink-0 max-sm:hidden"
          />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="border-admin-line bg-admin-panel text-admin-ink z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-(--radix-dropdown-menu-trigger-width) overflow-y-auto rounded-md border p-1 shadow-md"
          >
            <Menu.RadioGroup
              value={shown}
              onValueChange={(next) =>
                startTransition(async () => {
                  setShown(next);
                  setNotSaved(false);
                  const form = new FormData();
                  form.set("market", next);
                  try {
                    if (!(await chooseMarket(form))) setNotSaved(true);
                  } catch (err) {
                    unstable_rethrow(err); // a redirect (signed out) is Next's to follow
                    setNotSaved(true);
                  }
                })
              }
            >
              {options.map((m) => (
                <Menu.RadioItem
                  key={m.code}
                  value={m.code}
                  className="text-dense data-[highlighted]:bg-admin-well flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-sm px-3 outline-none select-none"
                >
                  {m.name}
                  <Menu.ItemIndicator>
                    <Icon icon={Check} size="sm" />
                  </Menu.ItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <span role="status" className="text-admin-warning text-xs max-sm:sr-only">
        {notSaved ? shellCopy.marketNotSaved : ""}
      </span>
    </div>
  );
}
