"use client";

import { useState, type PointerEvent } from "react";
import { Lines, niceTop } from "../../analytics/lines";
import { num } from "../../analytics/words";

// The report's one drawing: this month solid, the month before dashed, a point for each day. Pointing at (or touching)
// a day writes its number above it; the table under it has every number.

export function MonthChart({
  label,
  pick,
  month,
  before,
  days,
  daysBefore,
}: {
  label: string;
  pick: string;
  month: string;
  /** null: the month before isn't drawn. */
  before: string | null;
  /** null: a day that hasn't come yet. */
  days: readonly (number | null)[];
  daysBefore: readonly (number | null)[];
}) {
  const [at, setAt] = useState<number | null>(null);
  const top = niceTop(Math.max(0, ...[...days, ...daysBefore].map((n) => n ?? 0)));
  const last = days.length - 1;
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const part = box.width > 0 ? (e.clientX - box.left) / box.width : 0;
    setAt(Math.min(last, Math.max(0, Math.round(part * last))));
  };
  const [now, was] = at === null ? [null, null] : [days[at] ?? null, daysBefore[at] ?? null];
  return (
    <div className="flex flex-col gap-2 pt-3">
      <div className="text-admin-ink-muted flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5">
          <Key />
          {month}
        </span>
        {before ? (
          <span className="flex items-center gap-1.5">
            <Key dashed />
            {before}
          </span>
        ) : null}
        <span className="min-h-5 tabular-nums sm:ms-auto print:hidden">
          {at === null ? (
            pick
          ) : (
            <>
              {now === null ? null : (
                <b className="text-admin-ink">
                  {at + 1} {month}: {num(now)}
                </b>
              )}
              {now !== null && was !== null ? " · " : null}
              {was === null || !before ? null : `${before}: ${num(was)}`}
            </>
          )}
        </span>
      </div>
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
            // A finger that lifts leaves too: its day stays.
            onPointerLeave={(e) => (e.pointerType === "touch" ? undefined : setAt(null))}
          >
            <Lines label={label} solid={days} dashed={daysBefore} top={top} />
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
            className="text-admin-ink-muted flex justify-between pt-1 text-xs tabular-nums"
          >
            {[0, Math.round(last / 2), last].map((i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const Key = ({ dashed = false }: { dashed?: boolean }) => (
  <svg aria-hidden="true" viewBox="0 0 24 4" className="h-1 w-6">
    <path
      d="M0 2H24"
      className={dashed ? "stroke-admin-ink-muted" : "stroke-admin-ink"}
      strokeWidth={dashed ? 1.5 : 2.5}
      strokeDasharray={dashed ? "4 4" : undefined}
    />
  </svg>
);
