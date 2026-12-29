"use client";

import { useState, type PointerEvent } from "react";
import { analyticsCopy } from "./copy";
import type { Day } from "./figures";
import { Lines, niceTop } from "./lines";
import { dayWords, num } from "./words";

// The design's line chart: this period solid, the one before dashed, one measure at a time. A day with
// no figure is a gap in the line, never a 0. Pointing at (or touching) a day writes its number above the
// chart; the table under it has every number for a keyboard or a screen reader.

const copy = analyticsCopy.daily;
const METRICS = ["opens", "seen", "used", "sessions"] as const;
type Metric = (typeof METRICS)[number];
const NAMES: Record<Metric, string> = {
  opens: analyticsCopy.kpis.opened.label,
  seen: analyticsCopy.kpis.seen.label,
  used: analyticsCopy.kpis.used.label,
  sessions: analyticsCopy.kpis.sessions.label,
};

export function DailyChart({
  days,
  before,
  range,
}: {
  days: readonly Day[];
  before: readonly Day[];
  range: string;
}) {
  const [metric, setMetric] = useState<Metric>("opens");
  const [at, setAt] = useState<number | null>(null);
  const now = days.map((d) => d[metric]);
  const was = before.map((d) => d[metric]);
  const top = niceTop(Math.max(0, ...now.map((n) => n ?? 0), ...was.map((n) => n ?? 0)));
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const part = box.width > 0 ? (e.clientX - box.left) / box.width : 0;
    setAt(Math.min(days.length - 1, Math.max(0, Math.round(part * (days.length - 1)))));
  };
  const picked = at === null ? null : days[at];
  const pickedBefore = at === null ? null : before[at];
  const figure = (n: number | null) => (n === null ? analyticsCopy.notRecorded : num(n));
  const last = days.length - 1;
  const labels = [...new Set([0, Math.round(last / 2), last])].flatMap((i) => days[i] ?? []);

  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={copy.metric} className="flex flex-wrap gap-1">
          {METRICS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={m === metric}
              onClick={() => setMetric(m)}
              className={[
                "min-h-11 min-w-11 rounded-full border px-3 text-xs font-semibold",
                "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
                m === metric
                  ? "bg-admin-ink text-admin-panel border-transparent"
                  : "border-admin-line-strong text-admin-ink-muted hover:text-admin-ink",
              ].join(" ")}
            >
              {NAMES[m]}
            </button>
          ))}
        </div>
        <p className="text-admin-ink-muted ms-auto min-h-5 text-xs tabular-nums">
          {picked ? (
            <>
              <b className="text-admin-ink">
                {dayWords(picked.day)}: {figure(picked[metric])}
              </b>
              {pickedBefore
                ? ` · ${copy.beforeWas(figure(pickedBefore[metric]), dayWords(pickedBefore.day))}`
                : null}
            </>
          ) : (
            copy.pick
          )}
        </p>
      </div>
      {now.every((n) => n === null) && was.every((n) => n === null) ? (
        <p className="text-admin-ink-muted py-6">{analyticsCopy.notRecorded}</p>
      ) : (
        <div className="flex gap-2">
          <div
            aria-hidden="true"
            className="text-admin-ink-muted flex h-45 shrink-0 flex-col justify-between text-end text-xs leading-none tabular-nums"
          >
            <span>{num(top)}</span>
            <span>{num(top / 2)}</span>
            <span>0</span>
          </div>
          <div className="min-w-0 flex-1">
            <div
              className="relative h-45 touch-pan-y"
              onPointerMove={point}
              onPointerDown={point}
              onPointerLeave={() => setAt(null)}
            >
              <Lines label={copy.label(NAMES[metric], range)} solid={now} dashed={was} top={top} />
              {at === null ? null : (
                <span
                  aria-hidden="true"
                  className="bg-admin-ink-muted pointer-events-none absolute inset-y-0 w-px"
                  style={{ insetInlineStart: `${last > 0 ? (at / last) * 100 : 50}%` }}
                />
              )}
            </div>
            <div
              aria-hidden="true"
              className={`text-admin-ink-muted flex pt-1 text-xs tabular-nums ${labels.length > 1 ? "justify-between" : "justify-center"}`}
            >
              {labels.map((d) => (
                <span key={d.day}>{dayWords(d.day)}</span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
