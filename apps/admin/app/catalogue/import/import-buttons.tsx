"use client";

import { Button } from "@autoverse/ui";
import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { FormMessage } from "../../../components/form-message";
import { usePageReady } from "../../../components/use-page-ready";
import { UsersDialog } from "../../staff/dialog";
import { approveImport, checkCars, type ImportResult } from "./actions";
import { importCopy as copy, importFailures } from "./copy";

/** One action at a time, and what came of it. The page behind reads again by itself afterwards. */
function useAction() {
  const [busy, start] = useTransition();
  const [failure, setFailure] = useState<{ message: string; unconfirmed: boolean } | null>(null);
  const run = (call: () => Promise<ImportResult>, onDone?: () => void) =>
    start(async () => {
      setFailure(null);
      try {
        const result = await call();
        if (result.ok) onDone?.();
        else setFailure(result);
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out) is Next's to follow
        setFailure({ message: importFailures.unconfirmed, unconfirmed: true });
      }
    });
  return { busy, failure, run };
}

export function CheckButton({ again }: { again: boolean }) {
  const ready = usePageReady();
  const { busy, failure, run } = useAction();
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant={again ? "secondary" : "primary"}
        className="min-h-11 w-fit"
        disabled={!ready}
        loading={busy}
        onClick={() => run(checkCars)}
      >
        {again ? copy.checkAgain : copy.check}
      </Button>
      {failure ? <FormMessage message={failure.message} /> : null}
    </div>
  );
}

export function ApproveButton({ id, planName }: { id: string; planName: string }) {
  const ready = usePageReady();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { busy, failure, run } = useAction();
  // Nobody knows whether it went through: the dialog then only closes.
  const settled = failure?.unconfirmed ?? false;
  return (
    <>
      <Button
        ref={opener}
        type="button"
        className="min-h-11 w-fit"
        disabled={!ready}
        onClick={() => setOpen(true)}
      >
        {copy.approve}
      </Button>
      {open ? (
        <UsersDialog
          confirm
          title={copy.confirm.title}
          description={copy.confirm.description}
          busy={busy}
          opener={opener.current}
          onClose={() => setOpen(false)}
        >
          <FormMessage message={failure?.message ?? null} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {settled ? copy.confirm.close : copy.confirm.cancel}
            </Button>
            {settled ? null : (
              <Button
                type="button"
                className="min-h-11"
                loading={busy}
                onClick={() =>
                  run(
                    () => approveImport(id, planName),
                    () => setOpen(false),
                  )
                }
              >
                {copy.confirm.yes}
              </Button>
            )}
          </div>
        </UsersDialog>
      ) : null}
    </>
  );
}
