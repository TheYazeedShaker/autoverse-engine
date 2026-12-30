"use client";

import { Button } from "@autoverse/ui";
import { ConfirmAction } from "../../../components/confirm-action";
import { LINE, Notice, useDialog } from "../markets/parts";
import { runBinAction } from "./actions";
import type { BinRequest } from "./contract";
import { binCopy, binFailure } from "./copy";
import type { BinLine } from "./view";

const copy = binCopy.list;

/** Deleted cars or brands. Restore is only for who may change them. */
export function BinList({
  lines,
  empty,
  canRestore,
}: {
  lines: BinLine[];
  empty: string;
  canRestore: boolean;
}) {
  const { open, notice, begin, close, done } = useDialog<BinLine>();
  return (
    <>
      <Notice>{notice}</Notice>
      {lines.length === 0 ? <p className="text-admin-ink-muted">{empty}</p> : null}
      <ul className="empty:hidden">
        {lines.map((line) => (
          <li key={line.id} className={LINE}>
            <span className="flex min-w-0 flex-1 basis-56 flex-col">
              <span className="wrap-anywhere">
                <b className="font-semibold">{line.name}</b>{" "}
                <span className="text-admin-ink-muted">{line.slug}</span>
              </span>
              <span className="text-admin-ink-muted text-xs">{line.about}</span>
              {canRestore && line.waits ? <span className="text-xs">{line.waits}</span> : null}
            </span>
            {canRestore && !line.waits ? (
              <Button
                size="sm"
                variant="secondary"
                className="min-h-11"
                aria-label={copy.restoreOf(line.name)}
                onClick={(e) => begin(line, e.currentTarget)}
              >
                {copy.restore}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {open ? (
        <ConfirmAction
          title={copy.restoreAsk(open.what.name)}
          consequence={open.what.entity === "brand" ? copy.restoreBrand : copy.restoreCar}
          label={copy.restore}
          unconfirmed={binFailure.unconfirmed}
          action={() =>
            runBinAction({
              action: "restore",
              input: { entity: open.what.entity, id: open.what.id },
            } satisfies BinRequest)
          }
          opener={open.opener}
          onClose={close}
          onDone={() => done(copy.restored(open.what.name))}
        />
      ) : null}
    </>
  );
}
