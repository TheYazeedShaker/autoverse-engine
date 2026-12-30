"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";

/** Moves a mark: dragged anywhere on its picture, or a step at a time with the arrow keys. */
export function useMark(
  onMove: ((x: number, y: number) => void) | undefined,
  x: number,
  y: number,
) {
  const [held, setHeld] = useState(false);
  if (!onMove) return null;
  const round = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
  const to = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!box?.width || !box.height) return;
    onMove(
      round(((event.clientX - box.left) / box.width) * 100),
      round(((event.clientY - box.top) / box.height) * 100),
    );
  };
  return {
    held,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setHeld(true);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (held) to(event);
    },
    onPointerUp: () => setHeld(false),
    onPointerCancel: () => setHeld(false),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const step = event.shiftKey ? 2 : 0.2;
      const by = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      }[event.key];
      if (!by) return;
      event.preventDefault();
      onMove(round(x + (by[0] ?? 0)), round(y + (by[1] ?? 0)));
    },
  };
}
