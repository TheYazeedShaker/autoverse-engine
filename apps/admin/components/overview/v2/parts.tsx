import type { ReactNode } from "react";
import type { StaffMember } from "../../../lib/auth/decide";
import { requestCars } from "../../../lib/cars/car-map";
import { directoryOf, EVERYTHING, scopeOf } from "../../../lib/cars/directory";
import Link from "../../link";

// What the new Overview's parts share.

/** Which configurators count, for the market in the top bar, and what they are called. */
export async function placesOf(staff: StaffMember) {
  const { map, market, linked } = await requestCars(staff);
  const sides = map.state === "ok" ? map.sides : [];
  return {
    map,
    sides,
    linked,
    market: map.state === "ok" ? market : null,
    scope: scopeOf(sides, { ...EVERYTHING, market: map.state === "ok" ? market : null }),
    directory: directoryOf(sides, linked),
  };
}

export const MoreLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link
    href={href}
    prefetch={false}
    className="admin-link ms-auto flex min-h-11 items-center text-xs font-semibold"
  >
    {children}
  </Link>
);

export const ROW =
  "hover:bg-admin-well focus-visible:outline-admin-focus flex min-h-14 items-center gap-3 px-4 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2";
export const QUIET = "text-admin-ink-muted text-xs";
