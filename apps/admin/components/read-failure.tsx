import { Button } from "@autoverse/ui";
import type { ReadFailure } from "../lib/commercial/read";

const PANEL = "admin-card border-admin-line text-dense rounded-lg border px-4 py-4";

export function Loading({ children }: { children: string }) {
  return (
    <p role="status" className={`${PANEL} text-admin-ink-muted`}>
      {children}
    </p>
  );
}

/** Why a page has nothing to show, with a way on. Each kind has its own words. */
export function Failure({
  kind,
  words,
  retry,
  back,
}: {
  kind: ReadFailure;
  words: Record<ReadFailure, string>;
  /** This page's own address: a full load, so the read really runs again. */
  retry: string;
  back?: { label: string; href: string };
}) {
  const link =
    kind === "failed"
      ? { label: "Try again", href: retry }
      : kind === "not_found"
        ? back
        : undefined;
  return (
    <div
      role={kind === "missing" ? "status" : "alert"}
      className={`${PANEL} flex flex-wrap items-center gap-3`}
    >
      <p className={`me-auto ${kind === "missing" ? "text-admin-ink-muted" : "text-admin-error"}`}>
        {words[kind]}
      </p>
      {link ? (
        <Button asChild variant="secondary" className="min-h-11">
          <a href={link.href}>{link.label}</a>
        </Button>
      ) : null}
    </div>
  );
}
