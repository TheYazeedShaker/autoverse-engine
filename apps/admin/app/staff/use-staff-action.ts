"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runStaffAction } from "./actions";
import type { StaffRequest } from "./contract";
import { failureCopy } from "./copy";

/**
 * Runs one staff action and keeps its answer. `settled` is true once an answer leaves nothing to
 * retry safely (nobody knows whether it happened): the dialog then only closes.
 */
export function useStaffAction(onDone: () => void) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [settled, setSettled] = useState(false);

  function run(request: StaffRequest) {
    setError(null);
    start(async () => {
      try {
        const result = await runStaffAction(request);
        if (result.kind === "done") {
          onDone();
          return;
        }
        setError(result.message);
        setSettled(result.kind === "unconfirmed");
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out, two-step needed) is Next's to follow
        // The answer was lost on the way (offline, or the session ended before the action ran).
        setError(failureCopy.unconfirmed);
        setSettled(true);
        router.refresh();
      }
    });
  }
  return { busy, error, settled, run };
}
