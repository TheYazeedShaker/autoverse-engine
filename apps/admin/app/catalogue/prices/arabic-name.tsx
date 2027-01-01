"use client";

import { Button, TextField } from "@autoverse/ui";
import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { useAction } from "../../../components/use-action";
import { LINE, Notice, useDialog } from "../markets/parts";
import { runPriceAction } from "./actions";
import type { PriceRequest } from "./contract";
import { pricesCopy, pricesFailure } from "./copy";
import { isArabic } from "./rules";
import type { CarPricesView } from "./view";

const copy = pricesCopy.name;
type Name = CarPricesView["name"];

/** The car's Arabic name, and for whoever changes the catalogue, typing it or taking it off. */
export function ArabicName({ carId, name }: { carId: string; name: Name }) {
  const { open, notice, begin, close, done } = useDialog<Name>();
  return (
    <>
      <div className={LINE}>
        {name.arabic ? (
          <b lang="ar" dir="rtl" className="min-w-0 font-semibold wrap-anywhere">
            {name.arabic}
          </b>
        ) : (
          <span className="text-admin-ink-muted">{copy.none}</span>
        )}
        {name.may ? (
          <Button
            size="sm"
            variant="secondary"
            className="min-h-11"
            onClick={(e) => begin(name, e.currentTarget)}
          >
            {name.arabic ? copy.change : copy.add}
          </Button>
        ) : null}
      </div>
      <Notice>{notice}</Notice>
      {open ? (
        <Edit carId={carId} name={open.what} opener={open.opener} onClose={close} onDone={done} />
      ) : null}
    </>
  );
}

function Edit({
  carId,
  name,
  opener,
  onClose,
  onDone,
}: {
  carId: string;
  name: Name;
  opener: HTMLElement;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [typed, setTyped] = useState(name.arabic ?? "");
  const [bad, setBad] = useState(false);
  const text = typed.trim();
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(text ? copy.saved : copy.taken),
    unconfirmed: pricesFailure.unconfirmed,
  });
  return (
    <ActionDialog
      title={copy.dialog(name.english)}
      description={copy.note}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        // Opened by the page's script, so it can't be sent before it.
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const wrong = text !== "" && !isArabic(text);
          setBad(wrong);
          if (wrong) return;
          if (text === (name.arabic ?? "")) return onClose();
          run(() =>
            runPriceAction({
              action: "set_car_arabic_name",
              input: { model_id: carId, name_ar: text || null, expected_name_ar: name.kept },
            } satisfies PriceRequest),
          );
        }}
      >
        <TextField
          label={copy.label}
          lang="ar"
          dir="rtl"
          autoComplete="off"
          maxLength={120}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          error={bad ? copy.bad : undefined}
        />
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={copy.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
