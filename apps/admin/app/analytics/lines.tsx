// The page's line drawing: one line solid, one dashed, on three rules. Used by the day-by-day chart (in the
// browser) and the page speed card (on the server), so it holds no state.

const WIDTH = 600;
const HEIGHT = 180;

/** The next round number up, so the top line is one a person can read. */
export function niceTop(value: number): number {
  if (value <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 5, 10].map((n) => n * size).find((n) => n >= value) ?? value;
}

/** The line's path: a new piece after each gap; a day alone between gaps is a dot. */
export function linePath(values: readonly (number | null)[], top: number): string {
  const step = values.length > 1 ? WIDTH / (values.length - 1) : 0;
  let path = "";
  values.forEach((value, i) => {
    if (value === null) return;
    const x = (values.length > 1 ? i * step : WIDTH / 2).toFixed(1);
    const y = (HEIGHT - (value / top) * HEIGHT).toFixed(1);
    const starts = i === 0 || values[i - 1] === null;
    const alone = starts && (values[i + 1] ?? null) === null;
    path += `${starts ? "M" : "L"}${x} ${y}${alone ? "h0" : ""}`;
  });
  return path;
}

/** Fills its box; the words and numbers around it are the chart's own. */
export function Lines({
  label,
  solid,
  dashed,
  top,
}: {
  label: string;
  solid: readonly (number | null)[];
  dashed: readonly (number | null)[];
  top: number;
}) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="block h-full w-full overflow-visible"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {[0, 0.5, 1].map((part) => (
        <path
          key={part}
          d={`M0 ${HEIGHT * part}H${WIDTH}`}
          className="stroke-admin-line"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <path
        data-line="before"
        d={linePath(dashed, top)}
        className="stroke-admin-ink-muted"
        strokeWidth="1.5"
        strokeDasharray="4 4"
        vectorEffect="non-scaling-stroke"
      />
      <path
        data-line="now"
        d={linePath(solid, top)}
        className="stroke-admin-ink"
        strokeWidth={solid.filter((n) => n !== null).length === 1 ? 7 : 2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
