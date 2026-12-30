"use client";

import { Button, TextField } from "@autoverse/ui";
import { useId, useState } from "react";
import { NativeSelect } from "../leads/inbox/native-select";
import { changeClient, type ClientsResult } from "./actions";
import type { ClientsRequest } from "./contract";
import { editCopy, LINK_MARKETS } from "./edit-copy";
import { MARKET_CODE } from "./edit-rules";

// What the Clients page's forms share. Each form keeps what was on the screen when it opened, so a change
// somebody else saved meanwhile is refused, not written over.

export type Opened<T> = { what: T; opener: HTMLElement };
export const change = (request: ClientsRequest) => (): Promise<ClientsResult> =>
  changeClient(request);

export function Small({
  name,
  onClick,
  children,
}: {
  /** What it is about, for whoever hears only the button. */
  name?: string;
  onClick: (opener: HTMLElement) => void;
  children: string;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className="min-h-11"
      aria-label={name}
      onClick={(e) => onClick(e.currentTarget)}
    >
      {children}
    </Button>
  );
}

export function Notes({ label, value }: { label: string; value: string | null }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-fg text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        name="notes"
        rows={4}
        maxLength={2000}
        defaultValue={value ?? ""}
        className="border-fg-muted bg-field text-on-field focus-visible:outline-admin-focus w-full resize-y rounded-md border px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
      />
    </div>
  );
}

/** The form's texts, trimmed; "" as null. */
export function textsOf(form: HTMLFormElement): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [key, value] of new FormData(form))
    if (typeof value === "string") out[key] = value.replace(/\r\n/g, "\n").trim() || null;
  return out;
}

/** Only what differs from what was on the screen. */
export const changed = <T extends object>(now: T, was: object): Partial<T> =>
  Object.fromEntries(
    Object.entries(now).filter(([key, value]) => value !== (was as Record<string, unknown>)[key]),
  ) as Partial<T>;

const OTHER = "other";

/** A brand id like "name-qx" says its market itself, and N-Gen follows it while none is set. */
const noMarket = (brand: string | null) => {
  const own = /^.+-([a-z]{2,3})$/.exec(brand ?? "")?.[1];
  return own ? `From the brand's id (${own.toUpperCase()})` : editCopy.brand.noMarket;
};

/** Which market a brand opens under: none, one of ours, or another by its code. */
export function useMarket(initial: string | null) {
  const known = initial === null || LINK_MARKETS.some((m) => m.value === initial);
  const [pick, setPick] = useState(known ? (initial ?? "") : OTHER);
  const [code, setCode] = useState(known ? "" : initial!);
  const [error, setError] = useState<string>();
  const copy = editCopy.brand;
  return {
    /** The market, or undefined when the code isn't one: then the field says so. */
    read(): string | null | undefined {
      const typed = code.trim().toLowerCase();
      const bad =
        pick === OTHER &&
        (!MARKET_CODE.test(typed) || ["global", "internal", "company"].includes(typed));
      setError(bad ? copy.badCode : undefined);
      return bad ? undefined : pick === OTHER ? typed : pick || null;
    },
    fields: (brand: string | null) => (
      <>
        <NativeSelect
          showLabel
          label={copy.market}
          value={pick}
          onChange={(e) => setPick(e.target.value)}
          options={[
            { value: "", label: noMarket(brand) },
            ...LINK_MARKETS,
            { value: OTHER, label: copy.other },
          ]}
        />
        {pick === OTHER ? (
          <TextField
            label={copy.code}
            value={code}
            autoComplete="off"
            autoCapitalize="none"
            hint={copy.codeHint}
            error={error}
            onChange={(e) => setCode(e.target.value)}
          />
        ) : null}
      </>
    ),
  };
}
