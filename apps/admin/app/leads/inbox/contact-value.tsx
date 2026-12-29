"use client";

import { Button } from "@autoverse/ui";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { detailCopy as copy, failureCopy } from "./copy";
import type { RevealResult } from "./types";

// One phone or email (A9): masked, with "Reveal" for the people who may work the lead. The full value
// is only ever the answer to that one press, which the server records; it lives in this component's
// memory, never in the page's data, the address or storage, and goes when it is hidden or the page is
// left. Showing it again asks, and is recorded, again.

export function ContactValue({
  label,
  masked,
  onReveal,
}: {
  label: string;
  masked: string;
  /** Absent for anyone who may only read leads. */
  onReveal?: () => Promise<RevealResult>;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reveal = () =>
    startTransition(async () => {
      setFailure(null);
      try {
        const result = await onReveal?.();
        if (result?.ok) setShown(result.value);
        else setFailure(`${copy.notShown} ${result?.reason ?? ""}`.trim());
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out) is Next's to follow
        setFailure(`${copy.notShown} ${failureCopy.unconfirmed}`);
      }
    });

  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <b className="text-admin-ink tabular-nums" aria-live="polite">
        {shown ?? masked}
      </b>
      {onReveal ? (
        <Button
          size="sm"
          variant="ghost"
          className="min-h-11"
          loading={pending}
          aria-label={shown ? copy.hideLabel(label) : copy.revealLabel(label)}
          onClick={shown ? () => setShown(null) : reveal}
        >
          {shown ? copy.hide : copy.reveal}
        </Button>
      ) : null}
      {failure ? (
        <span role="alert" className="text-admin-error text-xs">
          {failure}
        </span>
      ) : null}
    </span>
  );
}
