"use client";

import { ChevronDown, StretchHorizontal } from "lucide-react";
import { cn } from "../../cn";
import { Icon } from "../Icon";
import { FILTER_SHEET_TRIGGER_CLASS } from "../FilterPanel/trigger-class";

// The range's compact view, as the approved showroom page: a pill that shuts every card at once, and a
// chevron on each card that opens or shuts it alone. Both only show a state the app holds.
//
// The card itself stays a server component. It reads its state from the chevron it contains (its
// aria-expanded, through :has), so what is announced and what is shown can't disagree, and a page of
// cards still ships no JavaScript of its own.

export interface CompactViewToggleProps {
  label: string;
  /** True while the pill is pressed. A card opened alone since then doesn't change it. */
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  className?: string;
}

/** The "Compact view" pill beside the result count. */
export function CompactViewToggle({
  label,
  pressed,
  onPressedChange,
  className,
}: CompactViewToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        FILTER_SHEET_TRIGGER_CLASS,
        "inline-flex min-h-11 items-center gap-2 whitespace-nowrap",
        pressed && "border-fg bg-fg text-bg",
        className,
      )}
    >
      <Icon icon={StretchHorizontal} size="sm" />
      {label}
    </button>
  );
}

export interface CardDetailsToggleProps {
  /** Names the card too, e.g. "Show details: Aurora GT". */
  label: string;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** The ids of the parts it shows and hides (the card's `collapsible` regions). */
  controls: string;
}

/** The chevron in a card's header. The ring is 32 px; the area that takes a press is over 44. */
export function CardDetailsToggle({
  label,
  expanded,
  onExpandedChange,
  controls,
}: CardDetailsToggleProps) {
  return (
    <button
      type="button"
      data-card-toggle
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={() => onExpandedChange(!expanded)}
      className="border-fg/20 text-fg-muted hover:border-fg/60 hover:text-fg focus-visible:ring-focus-ring relative grid size-8 shrink-0 place-items-center rounded-full border before:absolute before:-inset-2 before:content-[''] focus-visible:outline-none focus-visible:ring-2"
    >
      <Icon
        icon={ChevronDown}
        size="sm"
        className={cn(
          "transition-transform duration-(--av-dur-move) ease-(--av-ease-move) motion-reduce:transition-none",
          expanded && "rotate-180",
        )}
      />
    </button>
  );
}
