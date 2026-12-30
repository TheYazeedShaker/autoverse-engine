"use client";

import { TextField } from "@autoverse/ui";
import { useState, type ReactNode } from "react";
import { ConfirmAction } from "../../components/confirm-action";
import { Hint } from "../catalogue/markets/parts";
import { NativeSelect } from "../leads/inbox/native-select";
import { changeContract } from "./contract-actions";
import { contractCopy, contractFailure } from "./contract-copy";
import {
  ChangeArea,
  ChangeDialog,
  dayOf,
  Open,
  RowActions,
  type DialogProps,
  type Draft,
} from "./contract-parts";
import type { ContractToEdit } from "./contract-read";
import type { ContractRequest } from "./contract-request";
import type { ChargeEdit } from "./contract-view";
import { readNumber, SIZES } from "./contract-rules";
import { ITEM_KIND } from "./copy";
import { changed, textsOf } from "./edit-parts";

// What a client pays for on top of its plan. A charge changes nothing the client can use, so it is saved without the
// second question; removing one is asked. Once it is on an invoice, only its last day can change.

const copy = contractCopy.charge;
type Charge = ContractToEdit["charges"][number];
type Changes = Extract<ContractRequest, { action: "save_charge" }>["input"]["changes"];
type Edit = ChargeEdit;

export function Charges({ edit, children }: { edit: Edit; children: ReactNode }) {
  return (
    <ChangeArea
      footer={
        <Open dialog={(props) => <ChargeForm edit={edit} charge={null} what="" {...props} />}>
          {copy.add}
        </Open>
      }
    >
      {children}
    </ChangeArea>
  );
}

export function ChargeActions({
  edit,
  charge,
  what,
}: {
  edit: Edit;
  charge: Charge;
  what: string;
}) {
  if (charge.priced && !edit.may.amount) return <Hint>{copy.ownerOnly}</Hint>;
  return (
    <RowActions>
      <Open
        name={(charge.invoiced ? copy.lastDayName : copy.changeName)(what)}
        dialog={(props) => <ChargeForm edit={edit} charge={charge} what={what} {...props} />}
      >
        {charge.invoiced ? copy.lastDay : contractCopy.change}
      </Open>
      {charge.invoiced ? null : (
        <Open
          name={copy.removeName(what)}
          dialog={({ onDone, ...props }) => (
            <ConfirmAction
              title={copy.removeTitle(what)}
              consequence={copy.removeConsequence}
              label={copy.remove}
              unconfirmed={contractFailure.unconfirmed}
              action={() =>
                changeContract({
                  action: "remove_charge",
                  input: {
                    organisation_id: edit.client.id,
                    expected_state: edit.state,
                    id: charge.id,
                  },
                } satisfies ContractRequest)
              }
              onDone={() => onDone(copy.done.removed)}
              {...props}
            />
          )}
        >
          {copy.remove}
        </Open>
      )}
    </RowActions>
  );
}

function ChargeForm({
  edit,
  charge: was,
  what,
  ...dialog
}: DialogProps & { edit: Edit; charge: Charge | null; what: string }) {
  const [errors, setErrors] = useState<
    Partial<Record<"label" | "quantity" | "price" | "ends", string>>
  >({});
  const onlyEnd = was?.invoiced ?? false;
  const read = (form: HTMLFormElement): Draft | "nothing" | null => {
    const got = textsOf(form);
    const [starts, ends] = [onlyEnd ? was!.starts_on : dayOf(got.starts_on), dayOf(got.ends_on)];
    const quantity = readNumber(got.quantity ?? "", 0);
    const price = got.unit_price ? readNumber(got.unit_price, 2) : null;
    const found: typeof errors = {};
    if (starts && ends && ends < starts) found.ends = copy.order;
    if (!onlyEnd) {
      // One that was named only by what it points at keeps that.
      if (!got.label && !was?.ref) found.label = copy.needsLabel;
      if (!quantity || quantity > SIZES.quantity) found.quantity = copy.badQuantity;
      if (got.unit_price && price === null) found.price = contractCopy.badAmount;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return null;
    const now: Changes = onlyEnd
      ? { ends_on: ends }
      : {
          kind: got.kind as Charge["kind"],
          label: got.label ?? null,
          quantity: quantity!,
          recurring: got.recurring === "yes",
          starts_on: starts,
          ends_on: ends,
          ...(edit.may.amount ? { unit_price: price } : {}),
        };
    const changes = was
      ? changed(now, was)
      : (Object.fromEntries(Object.entries(now).filter(([, v]) => v !== null)) as Changes);
    if (Object.keys(changes).length === 0) return "nothing";
    return {
      change: {
        action: "save_charge",
        input: {
          organisation_id: edit.client.id,
          expected_state: edit.state,
          id: was?.id ?? null,
          changes,
        },
      },
      question: "",
    };
  };
  return (
    <ChangeDialog
      title={was ? copy.editTitle(what) : copy.addTitle}
      description={onlyEnd ? copy.invoiced : copy.description}
      features={edit.features}
      done={was ? copy.done.saved : copy.done.added}
      submitLabel={was ? contractCopy.save : copy.add}
      read={read}
      {...dialog}
    >
      {onlyEnd ? null : (
        <>
          <NativeSelect
            showLabel
            label={copy.kind}
            name="kind"
            defaultValue={was?.kind ?? "addon"}
            options={(["configurator", "addon", "production"] as const).map((k) => ({
              value: k,
              label: ITEM_KIND[k],
            }))}
          />
          <TextField
            label={copy.label}
            name="label"
            maxLength={SIZES.charge}
            autoComplete="off"
            defaultValue={was?.label ?? ""}
            error={errors.label}
          />
          <TextField
            label={copy.quantity}
            name="quantity"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={was?.quantity ?? 1}
            error={errors.quantity}
          />
          {edit.may.amount ? (
            <TextField
              label={copy.price(edit.currency)}
              name="unit_price"
              inputMode="decimal"
              autoComplete="off"
              hint={copy.priceHint}
              defaultValue={was?.unit_price ?? ""}
              error={errors.price}
            />
          ) : (
            <Hint>{copy.noPrice}</Hint>
          )}
          <NativeSelect
            showLabel
            label={copy.billed}
            name="recurring"
            defaultValue={(was?.recurring ?? true) ? "yes" : "no"}
            options={[
              { value: "yes", label: copy.recurring },
              { value: "no", label: copy.once },
            ]}
          />
          <TextField
            type="date"
            label={copy.starts}
            name="starts_on"
            defaultValue={was?.starts_on ?? ""}
          />
        </>
      )}
      <TextField
        type="date"
        label={copy.ends}
        name="ends_on"
        defaultValue={was?.ends_on ?? ""}
        error={errors.ends}
      />
    </ChangeDialog>
  );
}
