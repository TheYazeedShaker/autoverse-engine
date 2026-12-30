"use client";

import { TextField } from "@autoverse/ui";
import { useState, type ReactNode } from "react";
import { featureWords } from "../../lib/commercial/words";
import { Choose, Hint } from "../catalogue/markets/parts";
import { NativeSelect } from "../leads/inbox/native-select";
import { contractCopy } from "./contract-copy";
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
import { readNumber, SIZES } from "./contract-rules";
import type { ExceptionEdit } from "./contract-view";
import { textsOf } from "./edit-parts";

// What a client gets instead of what its plan says. An ended exception stays in the list; saving it again starts it
// again.

const copy = contractCopy.exception;
const TOKENS = "studio.credits_monthly";
type Exception = ContractToEdit["exceptions"][number];
type Feature = ContractToEdit["features"][number];
type Edit = ExceptionEdit;

export function Exceptions({
  edit,
  free,
  children,
}: {
  edit: Edit;
  /** What has no exception yet. */
  free: Feature[];
  children: ReactNode;
}) {
  return (
    <ChangeArea
      footer={
        <Open
          dialog={(props) => <ExceptionForm edit={edit} choices={free} was={null} {...props} />}
        >
          {copy.add}
        </Open>
      }
    >
      {children}
    </ChangeArea>
  );
}

export function ExceptionActions({
  edit,
  exception,
  feature,
}: {
  edit: Edit;
  exception: Exception;
  feature: Feature;
}) {
  const { label } = feature;
  return (
    <RowActions>
      <Open
        name={copy.changeName(label)}
        dialog={(props) => (
          <ExceptionForm edit={edit} choices={[feature]} was={exception} {...props} />
        )}
      >
        {contractCopy.change}
      </Open>
      {exception.ended ? null : (
        <Open
          name={copy.endName(label)}
          dialog={(props) => (
            <ChangeDialog
              title={copy.endTitle(label)}
              description={copy.endDescription}
              features={edit.features}
              done={copy.done.ended}
              confirmLabel={copy.end}
              read={() => ({
                change: {
                  action: "end_exception",
                  input: {
                    organisation_id: edit.client.id,
                    expected_state: edit.state,
                    key: exception.key,
                  },
                },
                question: copy.endQuestion(label, edit.client.name),
              })}
              {...props}
            >
              <Hint>{copy.planSays(featureWords(feature.kind, feature.plan_value ?? null))}</Hint>
            </ChangeDialog>
          )}
        >
          {copy.end}
        </Open>
      )}
    </RowActions>
  );
}

function ExceptionForm({
  edit,
  choices,
  was,
  ...dialog
}: DialogProps & {
  edit: Edit;
  /** What it can be for: the one it is for, once there is one. */
  choices: Feature[];
  was: Exception | null;
}) {
  const [key, setKey] = useState(was?.key ?? "");
  const [errors, setErrors] = useState<{ key?: string; value?: string; reason?: string }>({});
  const feature = choices.find((f) => f.key === key);
  const { client } = edit;

  const read = (form: HTMLFormElement): Draft | null => {
    const got = textsOf(form);
    const found: typeof errors = {};
    let value: boolean | number | string | null = got.value ?? null;
    if (!feature) found.key = copy.needsFeature;
    else if (feature.kind === "flag") value = got.value === "yes";
    else if (feature.kind === "number") {
      value = got.value ? readNumber(got.value, 0) : null;
      if ((got.value && value === null) || (!got.value && key === TOKENS))
        found.value = copy.badNumber;
    }
    if (!got.reason) found.reason = contractCopy.needsReason;
    setErrors(found);
    if (Object.keys(found).length > 0 || !feature) return null;
    return {
      change: {
        action: "save_exception",
        input: {
          organisation_id: client.id,
          expected_state: edit.state,
          key,
          value,
          reason: got.reason!,
          expires_on: dayOf(got.expires_on),
        },
      },
      question: copy.question(feature.label, client.name),
    };
  };
  const planValue = featureWords(feature?.kind, feature?.plan_value ?? null);
  return (
    <ChangeDialog
      title={copy.title(client.name)}
      description={copy.description}
      features={edit.features}
      done={copy.done.saved}
      read={read}
      {...dialog}
    >
      {was ? (
        <p className="font-semibold">{feature?.label}</p>
      ) : (
        <Choose
          label={copy.feature}
          value={key}
          onChange={setKey}
          error={errors.key}
          options={[
            { value: "", label: copy.choose },
            ...choices.map((f) => ({ value: f.key, label: f.label })),
          ]}
        />
      )}
      {feature ? (
        <>
          <Hint>{copy.planSays(planValue)}</Hint>
          {feature.kind === "number" ? (
            <TextField
              key={key}
              label={copy.value}
              name="value"
              inputMode="numeric"
              autoComplete="off"
              hint={key === TOKENS ? undefined : copy.noLimitHint}
              defaultValue={typeof was?.value === "number" ? was.value : ""}
              error={errors.value}
            />
          ) : (
            <NativeSelect
              key={key}
              showLabel
              label={copy.value}
              name="value"
              defaultValue={
                feature.kind === "flag"
                  ? was
                    ? was.value === true
                      ? "yes"
                      : "no"
                    : feature.plan_value === true
                      ? "no"
                      : "yes"
                  : typeof was?.value === "string"
                    ? was.value
                    : ""
              }
              options={
                feature.kind === "flag"
                  ? [
                      { value: "yes", label: copy.yes },
                      { value: "no", label: copy.no },
                    ]
                  : [
                      { value: "", label: copy.noLimit },
                      ...(feature.choices ?? []).map((c) => ({ value: c, label: c })),
                    ]
              }
            />
          )}
        </>
      ) : null}
      <TextField
        label={copy.reason}
        name="reason"
        maxLength={SIZES.reason}
        autoComplete="off"
        defaultValue={was?.reason ?? ""}
        error={errors.reason}
      />
      <TextField
        type="date"
        label={copy.until}
        name="expires_on"
        hint={copy.untilHint}
        defaultValue={was?.ended ? "" : (was?.expires_on ?? "")}
      />
    </ChangeDialog>
  );
}
