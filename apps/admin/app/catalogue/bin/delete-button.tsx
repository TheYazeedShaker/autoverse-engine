"use client";

import { Button } from "@autoverse/ui";
import { ConfirmAction } from "../../../components/confirm-action";
import { useDialog } from "../markets/parts";
import { runBinAction } from "./actions";
import type { BinRequest } from "./contract";
import { binCopy as copy, binFailure } from "./copy";

/** Asks first, always. Done, the action itself leads to Recently deleted. */
export function DeleteButton({
  of,
  label,
  ask,
  consequence,
}: {
  of: BinRequest["input"];
  label: string;
  ask: string;
  consequence: string;
}) {
  const { open, begin, close } = useDialog<null>();
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-11 self-start"
        onClick={(e) => begin(null, e.currentTarget)}
      >
        {label}
      </Button>
      {open ? (
        <ConfirmAction
          title={ask}
          consequence={consequence}
          label={copy.confirm}
          unconfirmed={binFailure.unconfirmed}
          action={() => runBinAction({ action: "soft_delete", input: of } satisfies BinRequest)}
          opener={open.opener}
          onClose={close}
          onDone={close}
        />
      ) : null}
    </>
  );
}
