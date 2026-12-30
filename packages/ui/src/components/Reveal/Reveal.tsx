"use client";

import { useReducedMotion } from "motion/react";
import { useTween } from "../../lazy-motion";
import { prefersReducedMotionNow } from "../../use-reduced-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../../cn";
import { semanticMotion } from "../../motion";

// Reveal and its helpers — scroll-into-view motion for the showroom (slice 8, from the approved page).
//
// - Server-rendered visible. Only what starts BELOW the fold is hidden, after hydration, and then
//   revealed as it scrolls in: nothing is ever invisible without JavaScript, and nothing the
//   visitor is already looking at flickers.
// - Reduced motion: nothing is hidden or moved; everything is present from the start.
// - `useSeenOnce` is the shared trigger: true once an element that started below the fold has been
//   seen (IntersectionObserver). Elements already in view at mount count as seen at once.

/** Whether an element starts below the fold, and, if so, whether it has been seen since. */
export function useSeenOnce<T extends Element>(threshold: number) {
  const ref = useRef<T>(null);
  const reduced = useReducedMotion();
  // "pending" until mount decides: SSR and the first client render show the final state.
  // "still": reduced motion, so nothing moves at all.
  const [state, setState] = useState<"pending" | "waiting" | "seen" | "still">("pending");

  useEffect(() => {
    const el = ref.current;
    // Read the preference directly too: motion's hook caches it, and a change must still win.
    if (reduced || prefersReducedMotionNow()) {
      setState("still");
      return;
    }
    if (!el || typeof IntersectionObserver === "undefined") {
      setState("seen");
      return;
    }
    if (el.getBoundingClientRect().top < window.innerHeight) {
      setState("seen");
      return;
    }
    setState("waiting");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("seen");
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, threshold]);

  return { ref, waiting: state === "waiting", animate: state === "seen" && !reduced };
}

export interface RevealProps {
  children: ReactNode;
  /** The stagger level: 0 for a header, 1 for what follows it (as approved). */
  level?: number;
  className?: string;
}

/** Fades its content in (opacity only) when it scrolls into view. */
export function Reveal({ children, level = 0, className }: RevealProps) {
  const { ref, waiting, animate } = useSeenOnce<HTMLDivElement>(0.18);
  const tween = useTween();
  // True between hiding the element (it starts below the fold) and showing it again.
  const hidden = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (waiting) {
      hidden.current = true;
      el.style.opacity = "0";
      return;
    }
    if (!hidden.current) return;
    hidden.current = false;
    if (!animate || !tween) {
      // Reduced motion, or the engine isn't here yet: it is simply there.
      el.style.opacity = "1";
      return;
    }
    const { duration, ease, stagger } = semanticMotion.sectionReveal;
    const controls = tween(el, { opacity: [0, 1] }, { duration, ease, delay: level * stagger });
    let done = false;
    void controls.then(() => {
      done = true;
    });
    // Cut short (React's strict mode runs an effect twice): back to hidden, so the next run fades it in.
    return () => {
      if (done) return;
      controls.cancel();
      hidden.current = true;
      el.style.opacity = "0";
    };
  }, [ref, waiting, animate, tween, level]);
  return (
    <div ref={ref} data-reveal={level} className={cn(className)}>
      {children}
    </div>
  );
}
