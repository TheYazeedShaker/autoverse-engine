// The browser's two SDKs: Sentry (error reports and a light trace sample) and PostHog (wired, and
// capturing nothing yet). Neither is needed to show the page or to use it, and together they were
// most of its JavaScript, so neither is in the first load (D31, docs/merge-map/decisions.md): each
// is fetched once the page has loaded and the browser is idle.
//
// Nothing is lost by waiting. An error or a rejection before Sentry has arrived is kept (a few of
// them) and reported when it does, and the first one fetches it at once. Reports the page makes
// itself go through withSentry, which does the same.
//
// Both keys are public and come from env. Without its key an SDK is never fetched.

type Sentry = typeof import("./sentry.lazy");

/** Reports kept while Sentry is on its way. A page that fails more often than this is one issue. */
const MAX_WAITING = 20;
/** The longest the browser may put "idle" off, once the page has loaded (ms). */
const IDLE_TIMEOUT_MS = 4000;

let sentry: Sentry | null = null;
let sentryLoading: Promise<void> | null = null;
const waiting: ((sdk: Sentry) => void)[] = [];

function warn(sdk: "sentry" | "posthog"): void {
  // Structured, no PII. The SDK that would report this is the one that didn't arrive.
  console.warn(JSON.stringify({ level: "warn", event: "client_sdk_load_failed", sdk }));
}

/** Runs `run` once the page has loaded and the browser is idle. Returns how to call it off. */
export function whenIdle(run: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  let cancel = () => undefined as void;
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      // Safari has no requestIdleCallback: the next task after load is idle enough.
      const id = window.setTimeout(run, 1);
      cancel = () => window.clearTimeout(id);
    }
  };
  if (document.readyState === "complete") schedule();
  else {
    window.addEventListener("load", schedule, { once: true });
    cancel = () => window.removeEventListener("load", schedule);
  }
  return () => cancel();
}

/** Fetches and starts Sentry, once. Resolves when it is ready, or when it could not be fetched. */
export function loadSentry(): Promise<void> {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return Promise.resolve();
  sentryLoading ??= import("./sentry.lazy")
    .then((sdk) => {
      // Keep tracePropagationTargets at its default (same origin). Widening it to the Supabase
      // origin would add sentry-trace/baggage to lead submits; capture-lead's CORS preflight allows
      // only the page contract's headers (services/shared/cors.ts), so every lead submit would fail.
      sdk.init({ dsn, enabled: true, sendDefaultPii: false, tracesSampleRate: 0.1 });
      sentry = sdk;
      for (const report of waiting.splice(0)) report(sdk);
    })
    .catch(() => {
      // The next report tries again.
      sentryLoading = null;
      warn("sentry");
    });
  return sentryLoading;
}

/**
 * Reports something to Sentry: now if it is here, otherwise as soon as it is (which this starts).
 * Without a DSN it does nothing, as the SDK itself would.
 */
export function withSentry(report: (sdk: Sentry) => void): void {
  if (sentry) {
    report(sentry);
    return;
  }
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  if (waiting.length < MAX_WAITING) waiting.push(report);
  void loadSentry();
}

/**
 * Error reports for this visit: Sentry at idle, and until it is here, the page's own two listeners,
 * which keep what goes wrong and fetch it at once. They go when Sentry's own take over, so nothing
 * is reported twice.
 */
export function startErrorReports(): void {
  if (typeof window === "undefined" || !process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  const onError = (event: ErrorEvent) => {
    const error: unknown = event.error ?? event.message;
    withSentry((sdk) => sdk.captureException(error));
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason;
    withSentry((sdk) => sdk.captureException(reason));
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  // Queued behind any early report, so it runs after Sentry has started and they were sent.
  waiting.push(() => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  });
  whenIdle(() => void loadSentry());
}

/** Next's router hook: a navigation span, once Sentry is here. Before that there is nothing to tell. */
export function routerTransitionStart(href: string, navigationType: string): void {
  sentry?.captureRouterTransitionStart(href, navigationType);
}

/**
 * PostHog: wired, but capturing nothing automatically. Consent defaults are per brand-market
 * (CLAUDE.md, "Data & tenancy") and no consent flow exists yet, so nothing is stored on the device
 * and nothing is captured implicitly: no cookies/storage, no autocapture, no automatic pageviews, no
 * session recording. Explicit, consent-aware capture arrives with the consumer journey spec
 * (Phase 1·C).
 */
export function startAnalytics(): void {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (typeof window === "undefined" || !key) return;
  whenIdle(() => {
    import("posthog-js")
      .then(({ default: posthog }) => {
        posthog.init(key, {
          api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com",
          persistence: "memory",
          autocapture: false,
          capture_pageview: false,
          capture_pageleave: false,
          disable_session_recording: true,
        });
      })
      .catch(() => warn("posthog"));
  });
}
