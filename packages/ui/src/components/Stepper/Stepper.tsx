import { Check, Lock } from "lucide-react";
import { cn } from "../../cn";
import { Icon } from "../Icon";

// Stepper — where something stands in an ordered process, e.g. the admin pipeline's seven stages
// (upload → … → publish). Each step is done, current or locked, and only one of them: the status is a
// single value, so a locked step can never also show done. The current step carries
// aria-current="step"; every step says its status in words for assistive technology, and its marker
// (a tick, its number, a lock) says it on screen, so colour is never the only signal.
//
// Vertical on small screens, a row from 1024 px. It shows where things stand; it is not navigation.

export type StepStatus = "done" | "current" | "locked";

export interface Step {
  id: string;
  label: string;
  status: StepStatus;
}

export interface StepperLabels {
  done: string;
  current: string;
  locked: string;
}

export const STEPPER_LABELS: StepperLabels = {
  done: "done",
  current: "current step",
  locked: "locked",
};

export interface StepperProps {
  /** What the steps are, e.g. "Pipeline": the list's accessible name. */
  label: string;
  steps: readonly Step[];
  labels?: Partial<StepperLabels>;
  className?: string;
}

const MARKER: Record<StepStatus, string> = {
  done: "bg-admin-ink text-admin-panel border-admin-ink",
  current: "border-admin-ink text-admin-ink bg-admin-panel border-2",
  locked: "border-admin-line-strong text-admin-ink-muted bg-admin-well",
};

export function Stepper({ label, steps, labels: overrides, className }: StepperProps) {
  const labels = { ...STEPPER_LABELS, ...overrides };
  return (
    <ol
      aria-label={label}
      className={cn("flex w-full flex-col gap-3 lg:flex-row lg:gap-2", className)}
    >
      {steps.map((step, i) => (
        <li
          key={step.id}
          aria-current={step.status === "current" ? "step" : undefined}
          data-status={step.status}
          className="flex min-w-0 flex-1 items-center gap-3 lg:flex-col lg:items-start lg:gap-2"
        >
          <span className="flex items-center gap-2 lg:w-full">
            <span
              aria-hidden="true"
              className={cn(
                "text-xs flex size-7 shrink-0 items-center justify-center rounded-full border font-semibold tabular-nums",
                MARKER[step.status],
              )}
            >
              {step.status === "done" ? (
                <Icon icon={Check} size="sm" />
              ) : step.status === "locked" ? (
                <Icon icon={Lock} size="sm" />
              ) : (
                i + 1
              )}
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "hidden h-px flex-1 lg:block",
                step.status === "done" ? "bg-admin-ink" : "bg-admin-line-strong",
                i === steps.length - 1 && "lg:hidden",
              )}
            />
          </span>
          <span
            className={cn(
              "text-dense min-w-0 break-words",
              step.status === "current" && "font-semibold",
              step.status === "locked" ? "text-admin-ink-muted" : "text-admin-ink",
            )}
          >
            {step.label}
            <span className="sr-only">, {labels[step.status]}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
