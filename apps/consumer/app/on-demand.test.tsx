// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lang } from "../lib/showroom/copy";
import { part, PartFailed, usePart } from "./on-demand";

// What happens when a part of the page can't be fetched. The four real parts are in
// parts-fail.test.tsx; the browser's own behaviour is checked by hand (PROGRESS.md).
const sentry = vi.hoisted(() => ({ init: vi.fn(), captureMessage: vi.fn() }));
vi.mock("@sentry/nextjs", () => sentry);
beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@sentry.example.test/1"));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

const GONE = new Error("Failed to load chunk https://brand.example/_next/static/chunks/abc.js");
const Thing = () => <p>The part</p>;
/** Fails for as many times as said, then gives the part. */
const failing = (times: number) => {
  const fetchIt = vi.fn(async () => {
    if (fetchIt.mock.calls.length <= times) throw GONE;
    return { default: Thing };
  });
  return fetchIt;
};

function Page({ of, lang = "en" }: { of: ReturnType<typeof part<object>>; lang?: Lang }) {
  const [asked, setAsked] = useState(0);
  const { Component, failed, retry } = usePart(of, asked);
  return (
    <main>
      <h1>The page</h1>
      <button onClick={() => setAsked((n) => n + 1)}>Press</button>
      {Component ? <Component /> : null}
      {failed ? <PartFailed lang={lang} onRetry={retry} onClose={() => setAsked(0)} /> : null}
    </main>
  );
}
const press = () => userEvent.click(screen.getByRole("button", { name: "Press" }));

describe("a part that is fetched when it is needed", () => {
  it("one failure is nobody's concern: it is tried once more", async () => {
    const fetchIt = failing(1);
    render(<Page of={part("lead_form", fetchIt)} />);
    await press();
    expect(await screen.findByText("The part")).toBeTruthy();
    expect(fetchIt).toHaveBeenCalledTimes(2);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("two failures: the page stays, says so, and 'Try again' fetches afresh", async () => {
    const fetchIt = failing(2);
    render(<Page of={part("lead_form", fetchIt)} />);
    await press();
    expect((await screen.findByRole("alert")).textContent).toContain("This couldn't open.");
    expect(screen.getByRole("heading", { name: "The page" })).toBeTruthy();
    const again = screen.getByRole("button", { name: "Try again" });
    expect(document.activeElement).toBe(again);
    await userEvent.click(again);
    expect(await screen.findByText("The part")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetchIt).toHaveBeenCalledTimes(3);
  });

  it("a later press fetches afresh too, with the notice open or closed", async () => {
    const fetchIt = failing(4);
    render(<Page of={part("lead_form", fetchIt)} />);
    await press();
    await screen.findByRole("alert");
    await press();
    await waitFor(() => expect(fetchIt).toHaveBeenCalledTimes(4));
    await screen.findByRole("alert");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await press();
    expect(await screen.findByText("The part")).toBeTruthy();
  });

  it("reports the part's name, and nothing else", async () => {
    render(<Page of={part("spec_drawer", failing(9))} />);
    await press();
    await screen.findByRole("alert");
    await waitFor(() =>
      expect(sentry.captureMessage.mock.calls).toEqual([
        ["page_part_failed", { level: "error", tags: { part: "spec_drawer" } }],
      ]),
    );
  });

  it("fetching ahead fails in silence, and doesn't spoil the press", async () => {
    const fetchIt = failing(1);
    const of = part("lead_form", fetchIt);
    of.preload();
    await act(async () => undefined);
    expect(sentry.captureMessage).not.toHaveBeenCalled();
    render(<Page of={of} />);
    await press();
    expect(await screen.findByText("The part")).toBeTruthy();
  });

  it("fetched ahead, the press shows it at once", async () => {
    const of = part("lead_form", failing(0));
    of.preload();
    await act(async () => undefined);
    render(<Page of={of} />);
    await press();
    expect(screen.getByText("The part")).toBeTruthy();
  });

  it("speaks the visitor's language, and offers WhatsApp only when there is one", () => {
    const { rerender } = render(<PartFailed lang="ar" onRetry={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("alert").getAttribute("dir")).toBe("rtl");
    expect(screen.getByRole("button", { name: "حاول مرة أخرى" })).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    rerender(
      <PartFailed
        lang="en"
        onRetry={() => {}}
        onClose={() => {}}
        whatsappHref="https://wa.me/201000000000"
      />,
    );
    expect(screen.getByRole("link", { name: /WhatsApp/ }).getAttribute("href")).toBe(
      "https://wa.me/201000000000",
    );
  });
});
