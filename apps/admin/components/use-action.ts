"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "../lib/action-result";

/**
 * Runs one action and keeps its answer. `settled` is true once an answer leaves nothing to retry
 * safely (nobody knows whether it happened): the dialog then only closes. `unconfirmed` says so in the
 * page's own words, for an answer that never arrived.
 */
export function useAction({ onDone, unconfirmed }: { onDone: () => void; unconfirmed: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    start(async () => {
      try {
        const result = await action();
        if (result.kind === "done") {
          onDone();
          return;
        }
        setError(result.message);
        setSettled(result.kind === "unconfirmed");
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out, two-step needed) is Next's to follow
        // The answer was lost on the way (offline, or the session ended before the action ran).
        setError(unconfirmed);
        setSettled(true);
        router.refresh();
      }
    });
  }
  return { busy, error, settled, run };
}
