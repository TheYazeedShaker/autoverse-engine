import { useId, type ReactNode } from "react";
import { Badge } from "../leads/badge";
import { carsCopy as copy } from "./copy";
import type { ListedCar } from "./read";
import { STATE_TONES } from "./words";

export function Panel({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense flex min-w-0 flex-col gap-3 rounded-lg border px-4 py-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 id={id} className="font-semibold">
          {title}
        </h3>
        {note ? <span className="text-admin-ink-muted text-xs">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

export const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">{children}</dl>
);

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-admin-ink-muted text-xs">{label}</dt>
      <dd className="wrap-anywhere">{children ?? copy.none}</dd>
    </div>
  );
}

export const Quiet = ({ children }: { children: ReactNode }) => (
  <p className="text-admin-ink-muted">{children}</p>
);

export const Arabic = ({ children }: { children: string }) => (
  <span lang="ar" dir="rtl">
    {children}
  </span>
);

export function CarBadges({ car }: { car: Pick<ListedCar, "publish_state" | "sale_status"> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone={STATE_TONES[car.publish_state]}>{copy.states[car.publish_state]}</Badge>
      {car.sale_status === "coming_soon" ? <Badge tone="warning">{copy.comingSoon}</Badge> : null}
    </span>
  );
}

/** A colour, or two on a diagonal. The colours are the car's own data, not design tokens. */
export function SwatchChip({ first, second }: { first: string | null; second: string | null }) {
  if (!first) {
    return (
      <span
        aria-hidden="true"
        className="border-admin-line-strong size-6 shrink-0 rounded-full border border-dashed"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-swatch=""
      className="border-admin-line-strong size-6 shrink-0 rounded-full border"
      style={{
        background: second ? `linear-gradient(135deg, ${first} 50%, ${second} 50%)` : first,
      }}
    />
  );
}
