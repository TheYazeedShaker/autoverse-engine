"use client";

import { usePathname, useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { AREAS, type AreaEntry } from "../../lib/areas";

// Where the person is going, from the moment they press until the page is there. Links, forms, the market
// switcher and Refresh report it (useGoing); the menu and the page show it. It is only what is on screen:
// nothing waits for it, and it ends by itself when the navigation does.

/** An address inside the admin, or null for this same page read again. */
type Going = { id: string; href: string | null } | null;

const Report = createContext<(id: string, going: Going) => void>(() => {});
const Now = createContext<Going>(null);

export function GoingProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<Going>(null);
  const report = useCallback(
    (id: string, going: Going) =>
      // The newest press wins; an older one that ends doesn't end it.
      setNow((was) => going ?? (was?.id === id ? null : was)),
    [],
  );
  // A link in the menu's drawer or in the search is gone as soon as it is pressed and can't say that its page
  // is here: the address does.
  const [path, query] = [usePathname(), useSearchParams().toString()];
  useEffect(() => setNow(null), [path, query]);
  return (
    <Report value={report}>
      <Now value={now}>{children}</Now>
    </Report>
  );
}

export function useGoing(pending: boolean, href: string | null) {
  const id = useId();
  const report = useContext(Report);
  useLayoutEffect(() => {
    if (pending) report(id, { id, href });
    else report(id, null);
  }, [pending, href, id, report]);
}

const areaAt = (path: string): AreaEntry | undefined => AREAS.find((a) => a.path === path);

export interface Whereabouts {
  /** The area on screen; undefined on a page without one. */
  here: AreaEntry | undefined;
  /** Another area that was asked for and isn't here yet, and what its address says. */
  next: AreaEntry | undefined;
  params: URLSearchParams;
  /** Something was asked for: another page, or this one again. */
  busy: boolean;
}

export function useWhereabouts(): Whereabouts {
  const here = usePathname();
  const going = useContext(Now);
  const [path = "", query] = (going?.href ?? "").split("#")[0]?.split("?") ?? [];
  return {
    here: areaAt(here),
    next: path && path !== here ? areaAt(path) : undefined,
    params: new URLSearchParams(query),
    busy: going !== null,
  };
}
