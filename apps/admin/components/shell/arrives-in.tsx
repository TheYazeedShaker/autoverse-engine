import { areaEntry } from "../../lib/areas";
import type { StaffArea } from "../../lib/auth/roles";
import { shellCopy } from "../../lib/copy";

/** An area that a later step builds: one line saying which. */
export function ArrivesIn({ area }: { area: StaffArea }) {
  const entry = areaEntry(area);
  return (
    <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
      {shellCopy.arrivesIn(entry.label, entry.arrivesIn)}
    </p>
  );
}
