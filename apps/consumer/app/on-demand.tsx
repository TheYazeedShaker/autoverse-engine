"use client";

import { Button } from "@autoverse/ui";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { withSentry } from "../lib/client-sdks";
import { COPY, type Lang } from "../lib/showroom/copy";

// The parts of the page that are fetched when they are needed (the lead form, the spec drawer, the
// phones' filter sheet, the dock), and what happens when one can't be: a weak network, or a file that
// a new release has replaced. The page always stays. A part that was asked for is tried once more,
// then PartFailed says so; the next press, or "Try again", fetches afresh.
//
// Not React.lazy: it keeps a failed import for good, and throws it while the page renders.

/** The one word a report names a part by. */
export type PartName = "lead_form" | "spec_drawer" | "filter_sheet" | "model_dock";

export interface Part<P> {
  /** The component, if it is here. */
  get: () => ComponentType<P> | null;
  /** Fetches it, with one more try. Null: it couldn't be, which is reported. Never rejects. */
  load: () => Promise<ComponentType<P> | null>;
  /** Fetches it ahead of need: one try, and silent, because nobody is waiting for it yet. */
  preload: () => void;
}

export function part<P>(
  name: PartName,
  fetchIt: () => Promise<{ default: ComponentType<P> }>,
): Part<P> {
  let here: ComponentType<P> | null = null;
  const once = () => fetchIt().then((mod) => (here = mod.default));
  return {
    get: () => here,
    load: async () => {
      if (here) return here;
      try {
        return await once().catch(once);
      } catch {
        // The part's name only: an error's own text has addresses in it.
        withSentry((sentry) =>
          sentry.captureMessage("page_part_failed", { level: "error", tags: { part: name } }),
        );
        return null;
      }
    },
    preload: () => {
      if (!here) void once().catch(() => undefined);
    },
  };
}

/**
 * A part once somebody has asked for it. `asked` counts the presses (0: not yet), so each press of a part
 * that isn't here fetches it afresh. `Component` is null until it is here.
 */
export function usePart<P>(wanted: Part<P>, asked: number) {
  const [state, setState] = useState<{ Component: ComponentType<P> | null; failed: boolean }>({
    Component: null,
    failed: false,
  });
  const [again, setAgain] = useState(0);
  // Fetched ahead: the press shows it at once.
  const Component = state.Component ?? (asked > 0 ? wanted.get() : null);
  const missing = asked > 0 && !Component;
  useEffect(() => {
    if (!missing) return;
    let live = true;
    setState({ Component: null, failed: false });
    void wanted.load().then((loaded) => {
      if (live) setState({ Component: loaded, failed: loaded === null });
    });
    return () => {
      live = false;
    };
  }, [wanted, asked, again, missing]);
  const retry = useCallback(() => setAgain((n) => n + 1), []);
  return { Component, failed: missing && state.failed, retry };
}

/** Says that what was pressed couldn't open, and what can be done. The page behind it stays usable. */
export function PartFailed({
  lang,
  onRetry,
  onClose,
  whatsappHref,
}: {
  lang: Lang;
  onRetry: () => void;
  onClose: () => void;
  /** For the lead form: the other way to reach the brand, when it has one. */
  whatsappHref?: string | null;
}) {
  const t = COPY[lang];
  const first = useRef<HTMLButtonElement>(null);
  // It answers a press, so the keyboard goes to it, and back to where it was when it closes.
  useEffect(() => {
    const before = document.activeElement;
    first.current?.focus();
    return () => {
      if (before instanceof HTMLElement && document.activeElement === document.body) before.focus();
    };
  }, []);
  return (
    <div
      role="alert"
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      data-part-failed
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="bg-surface-dark text-on-dark border-on-dark/10 fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-lg flex-wrap items-center gap-3 rounded-xl border p-4 text-sm shadow-lg [--av-bg:var(--av-surface-dark)] [--av-fg-muted:var(--av-on-dark-muted)] [--av-fg:var(--av-on-dark)]"
    >
      <p className="min-w-0 flex-1 basis-60">{t.partFailed}</p>
      <Button ref={first} size="md" onClick={onRetry}>
        {t.tryAgain}
      </Button>
      {whatsappHref ? (
        <Button asChild size="md" variant="secondary">
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
            {t.footerWhatsapp} <span className="sr-only">({t.newTab})</span>
          </a>
        </Button>
      ) : null}
      <Button size="md" variant="ghost" onClick={onClose}>
        {t.close}
      </Button>
    </div>
  );
}
