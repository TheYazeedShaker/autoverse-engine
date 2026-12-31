"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../../cn";
import { Icon } from "../Icon";

// TabRow — a row of links on one line, at every width. When they don't fit, the row scrolls sideways by
// itself (never the page): the open link is in view, and each side with more to it fades and has an arrow.
// The arrows are for a finger or a mouse only. Tab reaches every link and the browser scrolls to it, so
// for a keyboard and a screen reader they would only be in the way.
//
// Before any script runs it is a plain row that scrolls. Moves are instant, as in ModelCarousel: a
// browser's smooth scroll is motion outside the standard.

/** How far an arrow and its fade reach in: a link under it doesn't count as seen. */
const EDGE = 48;

export interface TabRowProps {
  /** List items, each with one link; the open one has aria-current. */
  children: ReactNode;
  /** The list's own classes, e.g. its gap. */
  className?: string;
}

export function TabRow({ children, className }: TabRowProps) {
  const list = useRef<HTMLUListElement>(null);
  const shown = useRef<Element | null>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const look = useCallback(() => {
    const row = list.current;
    if (!row) return;
    const over = row.scrollWidth - row.clientWidth;
    // Counted from the left in both directions: right to left, it starts at 0 and goes below it.
    const at = getComputedStyle(row).direction === "rtl" ? over + row.scrollLeft : row.scrollLeft;
    const [left, right] = [over > 1 && at > 1, over > 1 && over - at > 1];
    setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
  }, []);

  const bringOpen = useCallback(() => {
    const row = list.current;
    const open = row?.querySelector("[aria-current]") ?? null;
    shown.current = open;
    if (row && open && row.scrollWidth > row.clientWidth) {
      const [r, o] = [row.getBoundingClientRect(), open.getBoundingClientRect()];
      if (o.left < r.left + EDGE || o.right > r.right - EDGE)
        row.scrollLeft += o.left + o.width / 2 - (r.left + r.width / 2);
    }
    look();
  }, [look]);

  // Another link is open: bring it in. A refresh of the same page leaves the row where the person put it.
  useLayoutEffect(() => {
    if (list.current?.querySelector("[aria-current]") !== shown.current) bringOpen();
  });

  // A turned phone, or the font arriving.
  useEffect(() => {
    const row = list.current;
    if (!row) return;
    const watch = new ResizeObserver(bringOpen);
    for (const box of [row, ...row.children]) watch.observe(box);
    return () => watch.disconnect();
  }, [bringOpen]);

  const move = (by: 1 | -1) => {
    if (list.current) list.current.scrollLeft += by * (list.current.clientWidth - 2 * EDGE);
  };

  return (
    <div className="relative flex min-w-0">
      <ul
        ref={list}
        onScroll={look}
        // The padding is room for the focus ring, which the scrolling box would cut.
        className={cn(
          "-m-1 flex min-w-0 flex-1 scroll-px-12 overflow-x-auto overscroll-x-contain p-1 whitespace-nowrap",
          "[scrollbar-width:none] *:shrink-0 [&::-webkit-scrollbar]:hidden",
          className,
        )}
        style={{ maskImage: fade(more.left, more.right) }}
      >
        {children}
      </ul>
      {more.left ? <Arrow side="left" onPress={() => move(-1)} /> : null}
      {more.right ? <Arrow side="right" onPress={() => move(1)} /> : null}
    </div>
  );
}

const fade = (left: boolean, right: boolean) =>
  left || right
    ? `linear-gradient(to right, ${left ? "transparent var(--av-space-24), black var(--av-space-48)" : "black"}, ${
        right
          ? "black calc(100% - var(--av-space-48)), transparent calc(100% - var(--av-space-24))"
          : "black"
      })`
    : undefined;

function Arrow({ side, onPress }: { side: "left" | "right"; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-hidden="true"
      tabIndex={-1}
      // Pressing it doesn't take the focus: it goes away at the end of the row.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
      className={cn(
        "text-admin-ink absolute inset-y-0 flex min-h-11 w-11 items-center",
        side === "left" ? "left-0 justify-start" : "right-0 justify-end",
      )}
    >
      <Icon icon={side === "left" ? ChevronLeft : ChevronRight} size="sm" />
    </button>
  );
}
