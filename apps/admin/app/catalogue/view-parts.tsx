import { Button } from "@autoverse/ui";
import Link from "../../components/link";
import { useId, type ReactNode } from "react";
import { Badge } from "../leads/badge";
import { carsCopy as copy } from "./copy";
import type { CatalogueCar } from "./groups";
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

export function CarBadges({ car }: { car: Pick<ListedCar, "publish_state"> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone={STATE_TONES[car.publish_state]}>{copy.states[car.publish_state]}</Badge>
    </span>
  );
}

/** On a car in a list, only when its pictures are known not to be protected in a market shown. */
export function PicturesMark({ car }: { car: Pick<CatalogueCar, "sides" | "unprotected"> }) {
  if (!car.unprotected?.length) return null;
  const markets = car.sides.length > 1 ? car.unprotected.flatMap((m) => m ?? []).join(", ") : "";
  return <Badge tone="warning">{copy.pictures.mark(markets)}</Badge>;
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

/** A link into today's admin, in a new tab. Its accessible name says where it goes. */
export function CurrentAdminLink({
  href,
  primary = false,
  children,
}: {
  href: string;
  primary?: boolean;
  children: string;
}) {
  return (
    <Button asChild size="sm" variant={primary ? "primary" : "secondary"} className="min-h-11">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={copy.current.note}
        aria-label={`${children.replace(" ↗", "")}. ${copy.current.note}`}
      >
        {children}
      </a>
    </Button>
  );
}

export interface ListLine {
  key: string;
  /** Before the words: a count. */
  count?: number;
  label: string;
  note?: string;
  /** Without one, the line is only words. */
  href?: string;
  /** The link leaves this admin: a new tab. */
  outside?: boolean;
}

const LINE = "border-admin-line flex min-h-11 items-center gap-3 border-t py-1";

/** A short list beside a page: what still needs work, or where to go next. */
export function LineList({
  title,
  lines,
  empty,
}: {
  title: string;
  lines: ListLine[];
  empty?: string;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense min-w-0 rounded-lg border px-4 pb-2"
    >
      <h3 id={id} className="flex min-h-11 items-center font-semibold">
        {title}
      </h3>
      {lines.length === 0 ? (
        <p className={`${LINE} text-admin-ink-muted`}>{empty}</p>
      ) : (
        <ul>
          {lines.map((l) => {
            const words = (
              <>
                {l.count === undefined ? null : (
                  <b className="min-w-5 font-bold tabular-nums">{l.count}</b>
                )}
                <span className="min-w-0 flex-1 break-words">
                  <span className={l.note ? "font-semibold" : undefined}>{l.label}</span>
                  {l.note ? <span className="text-admin-ink-muted"> {l.note}</span> : null}
                </span>
              </>
            );
            const focus =
              "hover:bg-admin-well focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:-outline-offset-2";
            return (
              <li key={l.key}>
                {!l.href ? (
                  <p className={LINE}>{words}</p>
                ) : l.outside ? (
                  <a
                    href={l.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    // The whole line is the name; a line that is only a label says where it goes after it.
                    aria-label={
                      l.count === undefined && !l.note
                        ? `${l.label}. ${copy.current.note}`
                        : undefined
                    }
                    className={`${LINE} ${focus}`}
                  >
                    {words}
                    {l.count === undefined && !l.note ? null : (
                      <span className="sr-only">{copy.current.note}</span>
                    )}
                    <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <Link href={l.href} prefetch={false} className={`${LINE} ${focus}`}>
                    {words}
                    <span aria-hidden="true">›</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export const FigureRow = ({ children }: { children: ReactNode }) => (
  <section
    aria-label={copy.figures.label}
    className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9.5rem),1fr))] gap-3"
  >
    {children}
  </section>
);

/** Where the page is inside the catalogue. */
export function Trail({
  to,
  here,
}: {
  to: readonly { label: string; href: string }[];
  here: string;
}) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="text-dense flex flex-wrap items-center gap-x-2">
        {to.map((t) => (
          <li key={t.href} className="flex items-center gap-x-2">
            <Link
              href={t.href}
              prefetch={false}
              className="admin-link inline-flex min-h-11 min-w-11 items-center"
            >
              {t.label}
            </Link>
            <span aria-hidden="true" className="text-admin-ink-muted">
              /
            </span>
          </li>
        ))}
        <li aria-current="page" className="font-semibold">
          {here}
        </li>
      </ol>
    </nav>
  );
}

/** Beside every price that isn't the maker's own, in words. */
export const NotOfficial = () => <Badge tone="warning">{copy.source.notOfficial}</Badge>;
