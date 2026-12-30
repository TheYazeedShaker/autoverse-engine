"use client";

import { useState, type ReactNode } from "react";
import { NativeSelect } from "../../leads/inbox/native-select";
import { marketsCopy as copy } from "./copy";
import type { Choice } from "./view";

// What the two panels share: a row with its actions, a choice in a dialog, and the notice after a change.

export const LINE =
  "border-admin-line flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t py-2";

/** The dialog that is open, the button it came from, and what the last change did. */
export function useDialog<T>() {
  const [open, setOpen] = useState<{ what: T; opener: HTMLElement } | null>(null);
  const [notice, setNotice] = useState("");
  return {
    open,
    notice,
    begin(what: T, opener: HTMLElement) {
      setNotice("");
      setOpen({ what, opener });
    },
    close: () => setOpen(null),
    done(message: string) {
      setOpen(null);
      setNotice(message);
    },
  };
}

export const Notice = ({ children }: { children: string }) => (
  <p role="status" className="text-admin-success font-medium empty:hidden">
    {children}
  </p>
);

/** A list in a dialog, with its error said beside it. */
export function Choose({
  label,
  value,
  options,
  onChange,
  error,
}: {
  label: string;
  value: string;
  options: readonly Choice[];
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-1">
      <NativeSelect
        label={label}
        showLabel
        value={value}
        options={options}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? <p className="admin-form-error text-sm font-medium">{error}</p> : null}
    </div>
  );
}

export const pickMarket = (options: readonly { market: string; name: string }[]): Choice[] => [
  { value: "", label: copy.choose },
  ...options.map((o) => ({ value: o.market, label: o.name })),
];

export const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-admin-ink-muted text-sm">{children}</p>
);
