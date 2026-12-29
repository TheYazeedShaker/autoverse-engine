import { HelpTip, Icon } from "@autoverse/ui";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

// The page's shared pieces, as the approved design draws them: a panel, and a bar with its name and
// number above it. The bars are the theme's ink on its line colour, and the number is always written,
// so nothing depends on a colour.

export function Panel({
  id,
  title,
  note,
  help,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense min-w-0 rounded-lg border"
    >
      <div className="border-admin-line flex min-h-11 flex-wrap items-center gap-x-2 border-b px-4 py-1">
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {help ? (
          <HelpTip label={`About ${title.toLowerCase()}`} className="-my-1">
            {help}
          </HelpTip>
        ) : null}
        {note ? <span className="text-admin-ink-muted text-xs">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

export const Line = ({ children }: { children: ReactNode }) => (
  <p className="text-admin-ink-muted px-4 py-3">{children}</p>
);

export const FailedLine = ({ children }: { children: ReactNode }) => (
  <p role="status" className="text-admin-error px-4 py-3">
    {children}
  </p>
);

/** 0 to 100 as a bar; a little of it always shows when there is something. */
export function Bar({ value, inner }: { value: number; inner?: number }) {
  const width = (n: number) => `${n > 0 ? Math.min(100, Math.max(1.5, n)) : 0}%`;
  return (
    <span
      aria-hidden="true"
      className="bg-admin-line relative block h-2 w-full overflow-hidden rounded-full"
    >
      <span
        className={`absolute inset-y-0 start-0 rounded-full ${inner === undefined ? "bg-admin-ink" : "bg-admin-ink/40"}`}
        style={{ width: width(value) }}
      />
      {inner === undefined ? null : (
        <span
          className="bg-admin-ink absolute inset-y-0 start-0 rounded-full"
          style={{ width: width(inner) }}
        />
      )}
    </span>
  );
}

export function Bars({
  rows,
}: {
  rows: readonly { key: string; name: string; figure: string; bar: number }[];
}) {
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => (
        <li key={r.key} className="flex flex-col gap-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words">{r.name}</span>
            <span className="text-admin-ink-muted shrink-0 tabular-nums">{r.figure}</span>
          </span>
          <Bar value={r.bar} />
        </li>
      ))}
    </ul>
  );
}

/** What opens a <details>: its words, and an arrow that turns when it is open (no movement). */
export const Opener = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <Icon icon={ChevronDown} size="sm" className="ms-1 shrink-0 group-open:rotate-180" />
  </>
);

/** The same figures as a table, for anyone who would rather read than look. */
export function AsTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group border-admin-line border-t">
      <summary className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 cursor-pointer items-center px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2">
        <Opener>{label}</Opener>
      </summary>
      {children}
    </details>
  );
}

export const HEAD =
  "text-admin-ink-muted px-2.5 py-2 text-xs font-semibold tracking-wide uppercase first:ps-4 last:pe-4";
export const CELL = "px-2.5 py-2 first:ps-4 last:pe-4";
export const NUMBER = "text-end tabular-nums";
