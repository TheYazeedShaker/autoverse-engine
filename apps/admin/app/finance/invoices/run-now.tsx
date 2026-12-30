"use client";

import { Button } from "@autoverse/ui";
import { useRef } from "react";
import { ConfirmAction } from "../../../components/confirm-action";
import { Notice, useDialog } from "../../catalogue/markets/parts";
import { runMoneyWork } from "./actions";
import { invoicesCopy } from "./copy";

const copy = invoicesCopy.run;

/** The nightly money work, now, after a question. It says what it did. */
export function RunNow() {
  const { open, notice, begin, close, done } = useDialog<true>();
  const said = useRef("");
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-11"
        onClick={(e) => begin(true, e.currentTarget)}
      >
        {copy.button}
      </Button>
      <Notice>{notice}</Notice>
      {open ? (
        <ConfirmAction
          title={copy.title}
          consequence={copy.note}
          label={copy.label}
          unconfirmed={copy.slow}
          action={async () => {
            const answer = await runMoneyWork({});
            if (answer.kind === "done") said.current = answer.said;
            return answer;
          }}
          opener={open.opener}
          onClose={close}
          onDone={() => done(said.current)}
        />
      ) : null}
    </>
  );
}
