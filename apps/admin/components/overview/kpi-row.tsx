import { KpiCard } from "@autoverse/ui";
import type { OverviewCard } from "../../lib/overview/cards";
import { overviewCopy } from "../../lib/overview/copy";

// The design's row of KPI cards: four across on a desktop, two on a tablet, one on a phone. A role
// that may see fewer gets fewer, across the same width.

const COLUMNS: Record<number, string> = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
};
const grid = (n: number) => `grid grid-cols-1 gap-3 ${COLUMNS[n] ?? ""}`;

export function KpiRow({ cards }: { cards: readonly OverviewCard[] }) {
  if (cards.length === 0)
    return (
      <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
        {overviewCopy.noneForRole}
      </p>
    );
  return (
    <>
      {cards.some((c) => c.failed) ? (
        <p role="status" className="text-admin-warning text-dense">
          {overviewCopy.someFailed}
        </p>
      ) : null}
      <section aria-label={overviewCopy.figures} className={grid(cards.length)}>
        {cards.map((c) => (
          <KpiCard
            key={c.key}
            label={c.label}
            value={c.value}
            meta={c.meta}
            tone={c.failed ? "error" : "neutral"}
            help={{ label: `About ${c.label.toLowerCase()}`, text: c.help }}
          />
        ))}
      </section>
    </>
  );
}

/** The row while the figures load: the cards' own size, still, with one line for a screen reader. */
export function KpiRowLoading() {
  return (
    <div className={grid(4)}>
      <p role="status" className="sr-only">
        {overviewCopy.loading}
      </p>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="border-admin-line bg-admin-panel flex h-26 flex-col gap-2 rounded-lg border px-4 py-3"
        >
          <span className="bg-admin-line h-3 w-24 rounded-sm" />
          <span className="bg-admin-line h-7 w-16 rounded-sm" />
          <span className="bg-admin-line h-3 w-32 rounded-sm" />
        </div>
      ))}
    </div>
  );
}
