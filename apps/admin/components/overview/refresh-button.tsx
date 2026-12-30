"use client";

import { Icon } from "@autoverse/ui";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useGoing } from "../shell/going";
import { overviewCopy } from "../../lib/overview/copy";

// Reads the figures again, only when asked: the page never refreshes by itself. The figures on screen
// stay until the new ones arrive. A second press while it runs does nothing; the button isn't disabled
// then, so it keeps the focus.
export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useGoing(pending, null);
  return (
    <button
      type="button"
      aria-busy={pending}
      onClick={() => {
        if (!pending) startTransition(() => router.refresh());
      }}
      className={[
        "border-admin-line-strong text-admin-ink bg-admin-panel hover:bg-admin-well",
        "text-dense flex min-h-11 shrink-0 items-center gap-2 rounded-md border px-3 font-semibold",
        "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
        "transition-colors motion-reduce:transition-none aria-busy:opacity-70",
      ].join(" ")}
    >
      <Icon icon={RefreshCw} size="sm" className="text-admin-ink-muted" />
      {overviewCopy.refresh}
    </button>
  );
}
