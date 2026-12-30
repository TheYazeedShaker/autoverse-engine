"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTween } from "../../lazy-motion";
import { semanticMotion } from "../../motion";
import { useReducedMotionPreference } from "../../use-reduced-motion";
import { useSeenOnce } from "./Reveal";

// StatCount — a card's figure counting up from zero once the card is seen (slice 8; the approved
// card's `animateNumber`). The props are plain data, so a server component (VehicleCard) can render
// it: the final text is formatted on the server, and the tween formats with the same locale and
// numbering system, so its digits match. A motion value drives the text (React keeps its own node);
// the counting span is aria-hidden and assistive tech reads the final value from a visually hidden
// twin. Tabular digits, so the count never changes the stat's width. Reduced motion, or a card
// already in view: the final value, no count.

export interface StatCountProps {
  /** The formatted final value, e.g. "420" or "٦٫٤". */
  final: string;
  to: number;
  fractionDigits: number;
  locale: string;
  numberingSystem: string;
}

export function StatCount({ final, to, fractionDigits, locale, numberingSystem }: StatCountProps) {
  const reduced = useReducedMotionPreference();
  const { ref, waiting, animate } = useSeenOnce<HTMLSpanElement>(0.25);
  // Fetched after the page has rendered. A count that is due before it is here just shows its figure.
  const tween = useTween();
  // True between showing zero (the figure starts below the fold) and counting up from it.
  const zeroed = useRef(false);
  // What the span shows, written straight to it: a count never re-renders the card.
  const shown = useRef(final);
  const show = useCallback(
    (text: string) => {
      shown.current = text;
      if (ref.current) ref.current.textContent = text;
    },
    [ref],
  );
  const format = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        numberingSystem,
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      }),
    [locale, numberingSystem, fractionDigits],
  );

  useEffect(() => {
    if (waiting) {
      zeroed.current = true;
      show(format.format(0));
      return;
    }
    if (!zeroed.current || !animate || reduced || !tween) {
      zeroed.current = false;
      show(final);
      return;
    }
    zeroed.current = false;
    let done = false;
    const controls = tween(0, to, {
      ...semanticMotion.statCount,
      onUpdate: (v) => show(format.format(v)),
      onComplete: () => {
        done = true;
        show(final);
      },
    });
    // Cut short (React's strict mode runs an effect twice): back to zero, so the next run counts.
    return () => {
      if (done) return;
      controls.stop();
      zeroed.current = true;
      show(format.format(0));
    };
  }, [waiting, animate, reduced, tween, final, to, format, show]);

  return (
    <>
      <span ref={ref} aria-hidden="true" data-stat-count className="tabular-nums">
        {final}
      </span>
      <span className="sr-only">{final}</span>
    </>
  );
}
