"use client";

import { useEffect, useState } from "react";

// How the components a page shows at once animate without motion/react's engine in the page's
// first load (D31, docs/merge-map/decisions.md). They render plain elements in their final state,
// as the server does, and run their animations with motion/react's `animate`, which this file
// fetches once the page has rendered. An animation that is due before the engine is here doesn't
// wait for it: the element just shows.
//
// Why not `m` elements under <LazyMotion>: in this version of the library they bring the engine's
// core with them anyway (motion/react's `m` and `motion` each bring all of it; motion/react-m and
// LazyMotion bring about a third), which alone took the showroom over its ceiling.
//
// What is fetched whole when it is first needed keeps using `motion` directly: the drawer, the
// sheet, the lead modal, and the dock.

/** motion/react's `animate`: a number (from, to, options) or an element (element, keyframes, options). */
export type Tween = typeof import("motion/react").animate;

// Named in the import itself, so the bundler fetches what `animate` needs and not the whole library.
async function fetchTween(): Promise<Tween> {
  const { animate } = await import("motion/react");
  return animate;
}

let tween: Tween | null = null;
let fetching: Promise<Tween | null> | null = null;

/** Fetches `animate`, once. Resolves to null if it could not be fetched; the next call tries again. */
export function loadTween(): Promise<Tween | null> {
  fetching ??= fetchTween().then(
    (loaded) => (tween = loaded),
    () => {
      fetching = null;
      return null;
    },
  );
  return fetching;
}

/**
 * `animate`, or null while it is not here. Asking fetches it, and the component renders again when
 * it arrives. Whoever gets null shows the final state instead of animating to it.
 */
export function useTween(): Tween | null {
  const [ready, setReady] = useState<Tween | null>(() => tween);
  useEffect(() => {
    if (ready) return;
    let live = true;
    void loadTween().then((loaded) => {
      if (live && loaded) setReady(() => loaded);
    });
    return () => {
      live = false;
    };
  }, [ready]);
  return ready;
}
