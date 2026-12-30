import Link from "next/link";
import { count } from "../../lib/commercial/words";

/** One line for each thing to do: how many, what, and the first of them. The whole line is the link. */
export function TodoList({
  lines,
}: {
  lines: readonly {
    key: string;
    count: number;
    title: string;
    detail: string | null;
    href: string;
  }[];
}) {
  return (
    <ul className="divide-admin-line divide-y">
      {lines.map((l) => (
        <li key={l.key}>
          <Link
            href={l.href}
            prefetch={false}
            className="hover:bg-admin-well focus-visible:outline-admin-focus flex min-h-14 items-center gap-4 px-4 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <span className="min-w-8 text-xl font-semibold tabular-nums">{count(l.count)}</span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold">{l.title}</span>
              {l.detail ? (
                <span className="text-admin-ink-muted text-xs wrap-anywhere">{l.detail}</span>
              ) : null}
            </span>
            <span aria-hidden="true" className="text-admin-ink-muted">
              ›
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
