"use client";

import { useReducedMotionPreference } from "../../use-reduced-motion";
import { useEffect, useRef, type ReactNode } from "react";
import { useTween } from "../../lazy-motion";
import { semanticMotion } from "../../motion";
import { useSeenOnce } from "./Reveal";

// CarEntrance — a card's car drives into place as the card scrolls into view (slice 8; the approved
// card's `carIn`): from behind the car, fading in. The side view faces right and the frame mirrors
// it in RTL (ADR 0022), so one offset reads correctly in both directions. Transform and opacity
// only. Reduced motion, or a card already in view at load: the car is simply there.
//
// It replaces the frame's image layer (the element carrying the drop-shadow filter), so the moving
// layer composites its shadow once instead of repainting a filtered parent every frame.

export function CarEntrance({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotionPreference();
  const { ref, waiting, animate } = useSeenOnce<HTMLDivElement>(0.25);
  const tween = useTween();
  // True between moving the car to its start (it starts below the fold) and bringing it in.
  const away = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { duration, ease, delay, distance } = semanticMotion.carEntrance;
    // The transform property itself, with matching units: it runs on the compositor.
    const start = `translate(-${distance}, 0rem)`;
    const rest = "translate(0rem, 0rem)";
    if (waiting) {
      away.current = true;
      el.style.opacity = "0";
      el.style.transform = start;
      return;
    }
    if (!away.current) return;
    away.current = false;
    if (!animate || reduced || !tween) {
      // Reduced motion, or the engine isn't here yet: the car is simply there.
      el.style.opacity = "1";
      el.style.transform = rest;
      return;
    }
    const controls = tween(
      el,
      { opacity: [0, 1], transform: [start, rest] },
      { duration, ease, delay },
    );
    let done = false;
    void controls.then(() => {
      done = true;
    });
    // Cut short (React's strict mode runs an effect twice): back to the start, so the next run plays it.
    return () => {
      if (done) return;
      controls.cancel();
      away.current = true;
      el.style.opacity = "0";
      el.style.transform = start;
    };
  }, [ref, waiting, animate, reduced, tween]);
  return (
    <div ref={ref} data-car-entrance data-car-image className={className}>
      {children}
    </div>
  );
}
