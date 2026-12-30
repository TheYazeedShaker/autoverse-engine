"use client";

import { Button } from "@autoverse/ui";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { failureCopy, inboxCopy } from "./copy";
import type { ExportResult } from "./types";

// The export (A9): first how many people the file will hold, then the file. The server builds it,
// writes the audit entry and checks the role again; this only asks, and hands the file to the browser.

const copy = inboxCopy.export;

export function ExportButton({
  people,
  leads,
  none,
  onExport,
}: {
  people: number;
  leads: number;
  /** Why the button is grey, when there is nobody to export. */
  none: string;
  onExport: () => Promise<ExportResult>;
}) {
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      let result: ExportResult;
      try {
        result = await onExport();
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out) is Next's to follow
        result = { ok: false, reason: failureCopy.unconfirmed, unconfirmed: true };
      }
      setAsking(false);
      if (!result.ok) {
        setMessage({
          ok: false,
          text: result.unconfirmed ? result.reason : `${copy.failed} ${result.reason}`,
        });
        return;
      }
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = result.fileName;
      link.click();
      URL.revokeObjectURL(url);
      setMessage({ ok: true, text: copy.done(result.people) });
    });

  return (
    <div className="flex flex-col items-end gap-2 max-sm:items-start">
      {asking ? (
        <div
          role="group"
          aria-label={copy.open}
          className="admin-card border-admin-line text-dense flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3"
        >
          <p>{copy.ask(people, leads)}</p>
          <Button size="sm" className="min-h-11" loading={pending} onClick={run} autoFocus>
            {copy.confirm(people)}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="min-h-11"
            disabled={pending}
            onClick={() => setAsking(false)}
          >
            {copy.cancel}
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          className="min-h-11"
          disabled={people === 0}
          onClick={() => {
            setMessage(null);
            setAsking(true);
          }}
        >
          {copy.open}
        </Button>
      )}
      <p
        role="status"
        className={`text-xs ${message?.ok === false ? "text-admin-error" : "text-admin-ink-muted"}`}
      >
        {message?.text ?? (people === 0 ? none : null)}
      </p>
    </div>
  );
}
