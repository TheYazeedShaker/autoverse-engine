"use client";

import { Checkbox, TextField } from "@autoverse/ui";
import { useState } from "react";
import { money } from "../../lib/commercial/words";
import { Choose, Hint } from "../catalogue/markets/parts";
import { NativeSelect } from "../leads/inbox/native-select";
import { contractCopy } from "./contract-copy";
import {
  ChangeArea,
  ChangeDialog,
  dayOf,
  Open,
  type DialogProps,
  type Draft,
} from "./contract-parts";
import type { ContractToEdit } from "./contract-read";
import type { ContractRequest } from "./contract-request";
import { addDays, readNumber } from "./contract-rules";
import { cycleLead } from "./contract-view";
import { STATUS } from "./copy";
import { changed, Notes, textsOf } from "./edit-parts";

// A client's contract: added, changed and ended. A trial has its own last day and is never given a contract's.

const copy = contractCopy.contract;
type Changes = Extract<ContractRequest, { action: "save_contract" }>["input"]["changes"];

export function ContractActions({ edit }: { edit: ContractToEdit }) {
  if (edit.client.archived)
    return (
      <div className="px-4 py-3">
        <Hint>{contractCopy.archived}</Hint>
      </div>
    );
  return (
    <ChangeArea
      footer={
        <>
          {edit.contract ? (
            <Open dialog={(props) => <EndForm edit={edit} {...props} />}>
              {contractCopy.end.button}
            </Open>
          ) : null}
          <Open dialog={(props) => <ContractForm edit={edit} {...props} />}>
            {edit.contract ? copy.edit : copy.add}
          </Open>
        </>
      }
    />
  );
}

type FormProps = DialogProps & { edit: ContractToEdit };

function ContractForm({ edit, ...dialog }: FormProps) {
  const { contract: was, client, may, plans, today } = edit;
  const [plan, setPlan] = useState(was?.plan_id ?? "");
  const [status, setStatus] = useState(was?.status ?? "trial");
  const [cycle, setCycle] = useState(was?.billing_cycle ?? "monthly");
  const [ends, setEnds] = useState(was?.ends_on ?? "");
  const [pause, setPause] = useState(was?.auto_pause_on_end ?? false);
  const [errors, setErrors] = useState<{ plan?: string; starts?: string; price?: string }>({});
  const trial = status === "trial";
  const currency = was?.currency ?? client.currency;
  const chosen = plans.find((p) => p.id === plan);
  const list = cycle === "yearly" ? chosen?.price_yearly : chosen?.price_monthly;
  const days = edit.defaults?.trial_days_default;

  const statuses: (typeof status)[] = !was
    ? ["trial", "active"]
    : was.status === "trial"
      ? ["trial", "active", "paused"]
      : was.status === "past_due"
        ? ["past_due", "active", "paused"]
        : ["active", "paused"];

  const read = (form: HTMLFormElement): Draft | "nothing" | null => {
    const got = textsOf(form);
    const price = got.price ? readNumber(got.price, 2) : null;
    const starts = dayOf(got.starts_on);
    const found: typeof errors = {};
    // An older contract can be without a plan or a first day: then neither has to be given to change the rest.
    if (!plan && (!was || was.plan_id)) found.plan = copy.needsPlan;
    if (!starts && (!was || was.starts_on)) found.starts = contractCopy.badDay;
    if (got.price && price === null) found.price = contractCopy.badAmount;
    setErrors(found);
    if (Object.keys(found).length > 0) return null;
    const now: Changes = {
      status,
      billing_cycle: cycle,
      ...(plan ? { plan_id: plan } : {}),
      ...(starts ? { starts_on: starts } : {}),
      ...(trial
        ? { trial_ends_on: dayOf(got.trial_ends_on) }
        : {
            renews_on: dayOf(got.renews_on),
            ends_on: dayOf(ends),
            auto_pause_on_end: pause && Boolean(dayOf(ends)),
          }),
      ...(may.amount ? { price } : {}),
      ...(was?.notes_withheld ? {} : { notes: got.notes ?? null }),
    };
    const changes = was
      ? changed(now, was)
      : (Object.fromEntries(
          Object.entries(now).filter(([, v]) => v !== null && v !== false),
        ) as Changes);
    if (Object.keys(changes).length === 0) return "nothing";
    const per = cycle === "yearly" ? copy.aYear : copy.aMonth;
    return {
      change: {
        action: "save_contract",
        input: { organisation_id: client.id, expected_state: edit.state, changes },
      },
      question: (was ? copy.question : copy.addQuestion)(client.name),
      lead:
        changes.price === undefined
          ? cycleLead(changes.billing_cycle, was, may.amount)
          : changes.price === null
            ? copy.listPrice
            : copy.newPrice(`${money(changes.price, currency)} ${per}`),
    };
  };
  return (
    <ChangeDialog
      title={(was ? copy.editTitle : copy.addTitle)(client.name)}
      description={copy.description}
      features={edit.features}
      done={was ? copy.done.saved : copy.done.added}
      confirmLabel={was ? contractCopy.save : copy.add}
      read={read}
      {...dialog}
    >
      <Choose
        label={copy.plan}
        value={plan}
        onChange={setPlan}
        error={errors.plan}
        options={[
          ...(was?.plan_id ? [] : [{ value: "", label: was ? copy.noPlan : copy.choosePlan }]),
          ...plans.map((p) => ({ value: p.id, label: p.active ? p.name : copy.hidden(p.name) })),
        ]}
      />
      <NativeSelect
        showLabel
        label={copy.status}
        value={status}
        onChange={(e) => setStatus(e.target.value as typeof status)}
        options={statuses.map((s) => ({ value: s, label: STATUS[s].label }))}
      />
      {trial ? <Hint>{copy.trialHelp}</Hint> : null}
      <NativeSelect
        showLabel
        label={copy.cycle}
        value={cycle}
        onChange={(e) => setCycle(e.target.value as typeof cycle)}
        options={[
          { value: "monthly", label: copy.monthly },
          { value: "yearly", label: copy.yearly },
        ]}
      />
      <TextField
        type="date"
        name="starts_on"
        label={copy.starts}
        hint={copy.startsHint}
        defaultValue={was ? (was.starts_on ?? "") : today}
        error={errors.starts}
      />
      {trial ? (
        <TextField
          key="trial"
          type="date"
          name="trial_ends_on"
          label={copy.trialEnds}
          hint={copy.trialEndsHint}
          defaultValue={was ? (was.trial_ends_on ?? "") : days ? addDays(today, days) : ""}
        />
      ) : (
        <>
          <TextField
            type="date"
            name="renews_on"
            label={copy.renews}
            defaultValue={was?.renews_on ?? ""}
          />
          <TextField
            type="date"
            label={copy.ends}
            hint={copy.endsHint}
            value={ends}
            onChange={(e) => setEnds(e.target.value)}
          />
          {ends ? <Checkbox label={copy.pause} checked={pause} onCheckedChange={setPause} /> : null}
        </>
      )}
      {may.amount ? (
        <TextField
          name="price"
          inputMode="decimal"
          autoComplete="off"
          label={copy.price(cycle === "yearly" ? copy.aYear : copy.aMonth, currency)}
          hint={copy.priceHint(
            chosen?.currency && typeof list === "number" ? money(list, chosen.currency) : null,
          )}
          defaultValue={was?.price ?? ""}
          error={errors.price}
        />
      ) : (
        <Hint>{copy.ownerOnly}</Hint>
      )}
      {was?.notes_withheld ? (
        <Hint>{copy.hiddenNotes}</Hint>
      ) : (
        <Notes label={copy.notes} value={was?.notes ?? null} />
      )}
    </ChangeDialog>
  );
}

function EndForm({ edit, ...dialog }: FormProps) {
  const words = contractCopy.end;
  const { client } = edit;
  const [wrong, setWrong] = useState<string>();
  return (
    <ChangeDialog
      title={words.title(client.name)}
      description={words.description}
      features={edit.features}
      done={words.done}
      confirmLabel={words.button}
      {...dialog}
      read={(form) => {
        const typed = textsOf(form).typed;
        const right = typed === client.name.trim();
        setWrong(right ? undefined : words.wrong);
        return right
          ? {
              change: {
                action: "end_contract",
                input: {
                  organisation_id: client.id,
                  expected_state: edit.state,
                  typed_name: typed,
                },
              },
              question: words.question(client.name),
            }
          : null;
      }}
    >
      <TextField
        label={words.type(client.name)}
        name="typed"
        autoComplete="off"
        aria-required
        error={wrong}
      />
    </ChangeDialog>
  );
}
