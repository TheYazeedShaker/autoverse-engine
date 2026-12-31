"use client";

import { CardDetailsToggle } from "@autoverse/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { COMPACT_ATTRIBUTE, COMPACT_STORAGE_KEY } from "../lib/showroom/compact-script";
import { COPY, type Lang } from "../lib/showroom/copy";

// The range's compact view (the showroom plan, step 2b), as the approved page: the pill shuts or opens
// every card at once and is remembered for the visit; a card's own chevron changes that card alone,
// until the pill is pressed again.
//
// The cards are rendered on the server, so each has its chevron as a client component in a slot, and
// the card's looks follow from the chevron's aria-expanded (VehicleCard). Only a card's id and name
// cross the server/client boundary.

export interface CompactView {
  /** True while the pill is pressed. */
  compact: boolean;
  setCompact: (compact: boolean) => void;
  isShut: (cardId: string) => boolean;
  setShut: (cardId: string, shut: boolean) => void;
}

const NONE: Readonly<Record<string, boolean>> = {};

export const CompactContext = createContext<CompactView | null>(null);

export function useCompactView(): CompactView {
  // The first render is the server's: every chevron says open. The visit's choice is read right after
  // it; until then the cards are drawn shut by the attribute the page's inline script set.
  const [compact, setAll] = useState(false);
  const [own, setOwn] = useState(NONE);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(COMPACT_STORAGE_KEY) === "1") setAll(true);
    } catch {
      // Storage refused (a policy, a private window): every card starts open.
    }
  }, []);
  useEffect(() => {
    // The chevrons say it themselves now, so a card can be opened alone.
    if (compact) document.documentElement.removeAttribute(COMPACT_ATTRIBUTE);
  }, [compact]);
  const setCompact = useCallback((next: boolean) => {
    try {
      sessionStorage.setItem(COMPACT_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Storage refused: the choice lasts until the page is left.
    }
    setAll(next);
    setOwn(NONE);
  }, []);
  return useMemo(
    () => ({
      compact,
      setCompact,
      isShut: (id) => own[id] ?? compact,
      setShut: (id, shut) => setOwn((all) => ({ ...all, [id]: shut })),
    }),
    [compact, own, setCompact],
  );
}

/** A card's chevron. Renders nothing where the range has no compact view (its flag is off). */
export function CardChevron({
  cardId,
  name,
  controls,
  lang,
}: {
  cardId: string;
  name: string;
  controls: string;
  lang: Lang;
}) {
  const view = useContext(CompactContext);
  if (!view) return null;
  const shut = view.isShut(cardId);
  return (
    <CardDetailsToggle
      label={shut ? COPY[lang].showDetails(name) : COPY[lang].hideDetails(name)}
      expanded={!shut}
      onExpandedChange={(expanded) => view.setShut(cardId, !expanded)}
      controls={controls}
    />
  );
}
