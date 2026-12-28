import type { BadgeTone } from "./lead-words";

// A lead's type or status, as the approved design draws it: a small pill in the admin's muted status
// colours. The word carries the meaning; the colour only helps.

const TONE: Record<BadgeTone, string> = {
  info: "border-transparent bg-admin-info-bg text-admin-info",
  success: "border-transparent bg-admin-success-bg text-admin-success",
  warning: "border-transparent bg-admin-warning-bg text-admin-warning",
  neutral: "border-admin-line-strong text-admin-ink-muted",
};

export function Badge({ tone, children }: { tone: BadgeTone; children: string }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[tone]}`}
    >
      {children}
    </span>
  );
}
