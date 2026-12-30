"use client";

import { Button } from "@autoverse/ui";
import { ConfirmAction } from "../../../components/confirm-action";
import { FormMessage } from "../../../components/form-message";
import { useAction } from "../../../components/use-action";
import { LINE, Notice, useDialog } from "../markets/parts";
import { Panel, Quiet } from "../view-parts";
import { moment } from "../words";
import { changeSettings } from "./actions";
import { editCopy, editFailure } from "./copy";
import type { Editing } from "./form";
import type { History } from "./versions";

// What was saved for the car here, the newest first, and the way back to any of it.

const copy = editCopy.versions;
const { unconfirmed } = editFailure;
type Of = Pick<Editing, "brandKey" | "modelKey" | "fingerprint" | "seen">;

/** Shown while the newest version isn't live. */
export function Pending({ of, version }: { of: Of; version: number }) {
  const { busy, error, settled, run } = useAction({ onDone: () => {}, unconfirmed });
  const { brandKey, modelKey, fingerprint, seen } = of;
  return (
    <div className="admin-card border-admin-line text-dense flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-admin-warning font-semibold">{editCopy.pending.text(version)}</p>
        {error ? <FormMessage message={error} /> : null}
      </div>
      {settled ? null : (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="min-h-11"
          loading={busy}
          onClick={() =>
            run(() =>
              changeSettings({
                action: "try_again",
                brandKey,
                modelKey,
                fingerprint,
                seen,
                version,
              }),
            )
          }
        >
          {editCopy.pending.again}
        </Button>
      )}
    </div>
  );
}

export function Versions({ of, history }: { of: Of; history: History }) {
  const dialog = useDialog<number>();
  const { brandKey, modelKey, fingerprint, seen } = of;
  return (
    <Panel title={copy.title} note={copy.note}>
      <Notice>{dialog.notice}</Notice>
      {history.versions.length === 0 ? <Quiet>{copy.none}</Quiet> : null}
      <ul className="flex flex-col">
        {history.versions.map((v) => (
          <li key={v.version} className={LINE}>
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold">
                {copy.version(v.version)}
                {v.source === "found" ? `: ${copy.found.toLowerCase()}` : ""}
              </span>
              <span className="text-admin-ink-muted text-xs">
                {moment(v.created_at)}
                {v.created_by && v.source === "admin" ? ` ${copy.by(v.created_by)}` : ""}
                {" · "}
                {v.version === history.current
                  ? copy.current
                  : v.live_at
                    ? copy.was(moment(v.live_at))
                    : copy.never}
              </span>
            </span>
            {v.version === history.current || v.version === history.pending ? null : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="min-h-11"
                aria-label={copy.putBackName(v.version)}
                onClick={(e) => dialog.begin(v.version, e.currentTarget)}
              >
                {copy.putBack}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {dialog.open ? (
        <ConfirmAction
          title={copy.question(dialog.open.what)}
          consequence={copy.consequence}
          label={copy.putBack}
          unconfirmed={unconfirmed}
          opener={dialog.open.opener}
          action={() =>
            changeSettings({
              action: "put_back",
              brandKey,
              modelKey,
              fingerprint,
              seen,
              version: dialog.open?.what ?? 0,
            })
          }
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done)}
        />
      ) : null}
    </Panel>
  );
}
