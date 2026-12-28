import type { SelectHTMLAttributes } from "react";

// A short closed list in the admin's theme: the browser's own select, so it works in a plain form
// before any script runs. (packages/ui's Select is the lead form's, drawn on white.)

interface Props extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  /** Show the label above the list; otherwise it is there for assistive technology only. */
  showLabel?: boolean;
  options: readonly { value: string; label: string }[];
}

export function NativeSelect({ label, showLabel = false, options, ...props }: Props) {
  return (
    <label className="flex flex-col gap-1">
      <span className={showLabel ? "text-admin-ink-muted text-xs" : "sr-only"}>{label}</span>
      <select
        {...props}
        className="border-fg-muted bg-field text-on-field text-dense focus-visible:outline-admin-focus min-h-11 rounded-md border px-3 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
