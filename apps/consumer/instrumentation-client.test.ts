// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The browser's SDKs arrive after the page (D31). Two promises are held here:
// - privacy: until the consent flow exists (Phase 1·C), PostHog may be wired but must capture
//   nothing implicitly and store nothing on the device;
// - errors: whatever goes wrong before Sentry is here is still reported, once.
const posthog = vi.hoisted(() => ({ init: vi.fn() }));
const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
}));
vi.mock("posthog-js", () => ({ default: posthog }));
vi.mock("@sentry/nextjs", () => sentry);

// Idle comes when the test says so.
let idle: (() => void)[] = [];
const goIdle = () => idle.splice(0).forEach((run) => run());
const settle = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => {
  idle = [];
  vi.stubGlobal("requestIdleCallback", (run: () => void) => idle.push(run));
  vi.stubGlobal("cancelIdleCallback", () => undefined);
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "");
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

const fail = (error: Error) => window.dispatchEvent(new ErrorEvent("error", { error }));
/** A failure nothing listens for here: without its Error, so the test runner doesn't count it as its own. */
const failUnheard = () => window.dispatchEvent(new ErrorEvent("error", { message: "unheard" }));

describe("client instrumentation — PostHog", () => {
  it("is not fetched at all without a key", async () => {
    await import("./instrumentation-client");
    goIdle();
    await settle();
    expect(posthog.init).not.toHaveBeenCalled();
  });

  it("waits for idle, then starts with no autocapture, pageviews, recording or device storage", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test_public_key");
    await import("./instrumentation-client");
    await settle();
    expect(posthog.init).not.toHaveBeenCalled();
    goIdle();
    await vi.waitFor(() => expect(posthog.init).toHaveBeenCalledTimes(1));
    expect(posthog.init.mock.calls[0]![1]).toMatchObject({
      persistence: "memory",
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
    });
  });
});

describe("client instrumentation — Sentry", () => {
  const DSN = "https://key@sentry.example.test/1";

  it("is not fetched at all without a DSN, even when something fails", async () => {
    await import("./instrumentation-client");
    failUnheard();
    goIdle();
    await settle();
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it("starts once the page is idle, without PII", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    await import("./instrumentation-client");
    await settle();
    expect(sentry.init).not.toHaveBeenCalled();
    goIdle();
    await vi.waitFor(() => expect(sentry.init).toHaveBeenCalledTimes(1));
    expect(sentry.init.mock.calls[0]![0]).toMatchObject({ dsn: DSN, sendDefaultPii: false });
  });

  it("an error or a rejection before idle fetches it at once, and is reported after it starts", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    await import("./instrumentation-client");
    const error = new Error("early");
    fail(error);
    const reason = new Error("rejected");
    window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
    await vi.waitFor(() => expect(sentry.captureException).toHaveBeenCalledTimes(2));
    expect(sentry.captureException.mock.calls.map((c) => c[0])).toEqual([error, reason]);
    expect(sentry.init.mock.invocationCallOrder[0]!).toBeLessThan(
      sentry.captureException.mock.invocationCallOrder[0]!,
    );
    goIdle();
    await settle();
    expect(sentry.init).toHaveBeenCalledTimes(1);
  });

  it("once it is here, its own listeners take over: the page's no longer report", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    await import("./instrumentation-client");
    goIdle();
    await vi.waitFor(() => expect(sentry.init).toHaveBeenCalled());
    await settle();
    failUnheard();
    await settle();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("a navigation before it is here is let through; after, it is told", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    const { onRouterTransitionStart } = await import("./instrumentation-client");
    onRouterTransitionStart("/compare", "push");
    expect(sentry.captureRouterTransitionStart).not.toHaveBeenCalled();
    goIdle();
    await vi.waitFor(() => expect(sentry.init).toHaveBeenCalled());
    await settle();
    onRouterTransitionStart("/compare", "push");
    expect(sentry.captureRouterTransitionStart).toHaveBeenCalledWith("/compare", "push");
  });
});
