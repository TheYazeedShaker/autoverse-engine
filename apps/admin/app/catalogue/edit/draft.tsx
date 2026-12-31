"use client";

import { Checkbox, TextField } from "@autoverse/ui";
import { createContext, useContext, type ReactNode } from "react";
import { Choose } from "../markets/parts";
import { editCopy as copy } from "./copy";
import { apply, type Edits, type Sections, type Value } from "./rules";

// What somebody has changed and not saved yet, and the fields that change it. Each field names its place in
// the settings (rules.ts) and shows what is there with the changes made.

export interface Draft {
  before: Sections;
  /** With the changes made. */
  now: Sections;
  edits: Edits;
  errors: Record<string, string>;
  set: (place: string, value: Value) => void;
}

export const DraftContext = createContext<Draft | null>(null);
export function useDraft(): Draft {
  const draft = useContext(DraftContext);
  if (!draft) throw new Error("a field outside its form");
  return draft;
}

/** What is at a place; undefined for nothing. */
export function valueAt(sections: Sections, place: string): unknown {
  let at: unknown = sections;
  for (const key of place.split(".")) {
    if (Array.isArray(at)) {
      const byId = at.find(
        (x: unknown) => typeof x === "object" && x !== null && (x as { id?: unknown }).id === key,
      ) as unknown;
      at = byId ?? (at as unknown[])[Number(key)];
    } else if (typeof at === "object" && at !== null) at = (at as Record<string, unknown>)[key];
    else return undefined;
  }
  return at;
}

export const newDraft = (
  before: Sections,
  edits: Edits,
  errors: Record<string, string>,
  set: Draft["set"],
): Draft => ({ before, now: apply(before, edits), edits, errors, set });

/** The browser finds the first one that is wrong by its place. */
const anchor = (place: string) => ({ "data-place": place });

export function NumberField({
  label,
  place,
  hint,
  step,
  optional = false,
}: {
  label: string;
  place: string;
  hint?: string;
  step?: number;
  /** Empty means the configurator's own. */
  optional?: boolean;
}) {
  const { now, edits, errors, set } = useDraft();
  const there = valueAt(now, place);
  const value = place in edits ? edits[place] : there;
  return (
    <TextField
      {...anchor(place)}
      type="number"
      inputMode={step ? "decimal" : "numeric"}
      step={step ?? 1}
      label={label}
      hint={hint}
      placeholder={optional ? copy.standard : undefined}
      value={typeof value === "number" ? String(value) : ""}
      error={errors[place]}
      onChange={(e) => set(place, e.target.value === "" ? null : Number(e.target.value))}
    />
  );
}

export function WordsField({
  label,
  place,
  hint,
  optional = false,
}: {
  label: string;
  place: string;
  hint?: string;
  optional?: boolean;
}) {
  const { now, edits, errors, set } = useDraft();
  const value = place in edits ? edits[place] : valueAt(now, place);
  return (
    <TextField
      {...anchor(place)}
      label={label}
      hint={hint}
      autoComplete="off"
      placeholder={optional ? copy.standard : undefined}
      value={typeof value === "string" || typeof value === "number" ? String(value) : ""}
      error={errors[place]}
      onChange={(e) => set(place, optional && e.target.value === "" ? null : e.target.value)}
    />
  );
}

export function PickField({
  label,
  place,
  saves = place,
  options,
  none,
}: {
  label: string;
  place: string;
  /** Where the choice goes, when that isn't where the value is read. */
  saves?: string;
  options: readonly { id: string; label: string }[];
  /** What no choice means; without it one has to be chosen. */
  none?: string;
}) {
  const { now, errors, set } = useDraft();
  const there = valueAt(now, place);
  const value = typeof there === "string" || typeof there === "number" ? String(there) : "";
  // A file can name something the car no longer has: it is shown as it is until another is chosen.
  const gone = value !== "" && !options.some((o) => o.id === value);
  return (
    <div {...anchor(saves)}>
      <Choose
        label={label}
        value={value}
        options={[
          ...(none !== undefined || value === ""
            ? [{ value: "", label: none ?? copy.noChoice }]
            : []),
          ...(gone ? [{ value, label: value }] : []),
          ...options.map((o) => ({ value: o.id, label: o.label })),
        ]}
        onChange={(v) => set(saves, v === "" ? null : v)}
        error={errors[saves]}
      />
    </div>
  );
}

export function CheckField({
  label,
  place,
  checked,
  locked = false,
}: {
  label: string;
  place: string;
  checked: boolean;
  /** Shown as it is, and can't be changed. */
  locked?: boolean;
}) {
  const { errors, set } = useDraft();
  return (
    <Checkbox
      // The words are 44 px high, so a thumb finds them.
      className="[&_button]:mt-3 [&_label]:flex-1 [&_label]:py-2.75"
      label={label}
      checked={checked}
      disabled={locked}
      error={errors[place]}
      onCheckedChange={(on) => set(place, on)}
    />
  );
}

export const Fields = ({ children }: { children: ReactNode }) => (
  <div className="grid items-start gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
);
