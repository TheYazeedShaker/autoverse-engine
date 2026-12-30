"use client";

import { TextField } from "@autoverse/ui";
import { useState, type ReactNode } from "react";
import { count, dayWords, money } from "../../lib/commercial/words";
import { Hint } from "../catalogue/markets/parts";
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
import { addMonths, readNumber, SIZES } from "./contract-rules";
import type { Topup, TopupEdit } from "./contract-view";
import { textsOf } from "./edit-parts";

// A client's top-ups: added, and a wrong one taken back by a second entry. None is ever deleted.

const copy = contractCopy.topup;
type Edit = TopupEdit;

export function Topups({ edit, children }: { edit: Edit; children: ReactNode }) {
  return (
    <ChangeArea
      footer={
        edit.topups_open ? (
          <Open dialog={(props) => <TopupForm edit={edit} {...props} />}>{copy.add}</Open>
        ) : (
          <Hint>{copy.closed}</Hint>
        )
      }
    >
      {children}
    </ChangeArea>
  );
}

type FormProps = DialogProps & { edit: Edit };
const OTHER = "";

function TopupForm({ edit, ...dialog }: FormProps) {
  const { client, currency, today, defaults } = edit;
  // The price list is in dollars: for a client billed in pounds the price is typed.
  const sizes = currency === "USD" ? (defaults?.topup_packs ?? []) : [];
  const months = defaults?.topup_validity_months;
  const [size, setSize] = useState(OTHER);
  const [tokens, setTokens] = useState("");
  const [price, setPrice] = useState("");
  const [bought, setBought] = useState(today);
  const [until, setUntil] = useState(months ? addMonths(today, months) : "");
  const [errors, setErrors] = useState<
    Partial<Record<"tokens" | "price" | "bought" | "until", string>>
  >({});
  const read = (form: HTMLFormElement): Draft | null => {
    const [n, paid] = [readNumber(tokens, 0), readNumber(price, 2)];
    const found: typeof errors = {};
    if (!n || n > SIZES.tokens) found.tokens = copy.badTokens;
    if (paid === null) found.price = contractCopy.badAmount;
    if (!dayOf(bought)) found.bought = contractCopy.badDay;
    if (!dayOf(until)) found.until = contractCopy.badDay;
    setErrors(found);
    if (Object.keys(found).length > 0 || !n || paid === null) return null;
    return {
      change: {
        action: "add_topup",
        input: {
          organisation_id: client.id,
          expected_state: edit.state,
          tokens: n,
          price: paid,
          bought_on: bought,
          expires_on: until,
          note: textsOf(form).note ?? null,
        },
      },
      question: copy.question(client.name, count(n), money(paid, currency)),
      lead: paid > 0 ? copy.invoice : undefined,
    };
  };
  return (
    <ChangeDialog
      title={copy.title(client.name)}
      description={copy.description}
      features={edit.features}
      done={copy.done.added}
      confirmLabel={copy.add}
      read={read}
      {...dialog}
    >
      {sizes.length > 0 ? (
        <NativeSelect
          showLabel
          label={copy.size}
          value={size}
          onChange={(e) => {
            setSize(e.target.value);
            const picked = sizes.find((s) => String(s.tokens) === e.target.value);
            if (!picked) return;
            setTokens(String(picked.tokens));
            setPrice(String(picked.price));
          }}
          options={[
            { value: OTHER, label: copy.otherSize },
            ...sizes.map((s) => ({
              value: String(s.tokens),
              label: copy.sizeName(count(s.tokens), money(s.price, "USD")),
            })),
          ]}
        />
      ) : null}
      <TextField
        label={copy.tokens}
        inputMode="numeric"
        autoComplete="off"
        value={tokens}
        onChange={(e) => {
          setTokens(e.target.value);
          setSize(OTHER);
        }}
        error={errors.tokens}
      />
      <TextField
        label={copy.price(currency)}
        inputMode="decimal"
        autoComplete="off"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        error={errors.price}
      />
      <TextField
        type="date"
        label={copy.bought}
        max={today}
        value={bought}
        onChange={(e) => {
          const day = e.target.value;
          setBought(day);
          if (months && dayOf(day)) setUntil(addMonths(day, months));
        }}
        error={errors.bought}
      />
      <TextField
        type="date"
        label={copy.until}
        value={until}
        onChange={(e) => setUntil(e.target.value)}
        error={errors.until}
      />
      <TextField label={copy.note} name="note" maxLength={SIZES.reason} autoComplete="off" />
    </ChangeDialog>
  );
}

/** One top-up's way back, while something of it is left to take back. paid: what is left of its price. */
export function TopupActions({ edit, topup, paid }: { edit: Edit; topup: Topup; paid: number }) {
  return (
    <Open
      name={copy.takeBackName(copy.what(count(topup.tokens), dayWords(topup.bought_on)))}
      dialog={(props) => <TakeBack edit={edit} topup={topup} paid={paid} {...props} />}
    >
      {copy.takeBack}
    </Open>
  );
}

function TakeBack({ edit, topup, paid, ...dialog }: FormProps & { topup: Topup; paid: number }) {
  const { client } = edit;
  const [errors, setErrors] = useState<Partial<Record<"tokens" | "price" | "reason", string>>>({});
  const left = Math.max(0, Math.floor(topup.left));
  return (
    <ChangeDialog
      title={copy.correctTitle}
      description={copy.correctDescription(count(left))}
      features={edit.features}
      done={copy.done.corrected}
      confirmLabel={copy.takeBack}
      {...dialog}
      read={(form) => {
        const got = textsOf(form);
        const [tokens, price] = [readNumber(got.tokens ?? "0", 0), readNumber(got.price ?? "0", 2)];
        const found: typeof errors = {};
        if (tokens === null || tokens > left) found.tokens = copy.badBack(count(left));
        if (price === null || price > paid)
          found.price = copy.badPriceBack(money(paid, topup.currency));
        if (tokens === 0 && price === 0) found.tokens = copy.nothingBack;
        if (!got.reason) found.reason = contractCopy.needsReason;
        setErrors(found);
        if (Object.keys(found).length > 0 || tokens === null || price === null) return null;
        return {
          change: {
            action: "correct_topup",
            input: {
              organisation_id: client.id,
              expected_state: edit.state,
              id: topup.id,
              tokens,
              price,
              reason: got.reason!,
            },
          },
          question: copy.correctQuestion(client.name, count(tokens), money(price, topup.currency)),
        };
      }}
    >
      {topup.invoiced ? <Hint>{copy.invoiced}</Hint> : null}
      <TextField
        label={copy.tokensBack}
        name="tokens"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={left}
        error={errors.tokens}
      />
      <TextField
        label={copy.priceBack(topup.currency)}
        name="price"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={left === topup.tokens ? paid : 0}
        error={errors.price}
      />
      <TextField
        label={contractCopy.exception.reason}
        name="reason"
        maxLength={SIZES.correction}
        autoComplete="off"
        error={errors.reason}
      />
    </ChangeDialog>
  );
}
