// @vitest-environment jsdom
// The status screens (A3a): each is one sentence and one button, the sentence is the page's only
// heading, and nothing on them crashes or renders blank.
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "../app/error";
import LinkExpiredPage from "../app/link-expired/page";
import NoAccessPage from "../app/no-access/page";
import NotFound from "../app/not-found";
import SignedOutPage from "../app/signed-out/page";
import TooManyAttemptsPage from "../app/too-many-attempts/page";
import WentWrongPage from "../app/went-wrong/page";
import { statusCopy } from "../lib/copy";

// The error boundary's retry refreshes the route from the server: the App Router's own hook,
// stood in for here (it needs a mounted router).
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(cleanup);

const signedOut = (reason?: string) =>
  SignedOutPage({ searchParams: Promise.resolve(reason ? { reason } : {}) });

const screens: [
  string,
  () => ReactElement | Promise<ReactElement>,
  (typeof statusCopy)[keyof typeof statusCopy],
][] = [
  ["signed out", () => signedOut(), statusCopy.signedOut],
  ["signed out: access switched off", () => signedOut("inactive"), statusCopy.inactive],
  ["signed out: not staff", () => signedOut("not_staff"), statusCopy.notStaff],
  [
    "signed out: an unknown reason reads as a plain sign-out",
    () => signedOut("<script>"),
    statusCopy.signedOut,
  ],
  ["no access", NoAccessPage, statusCopy.noAccess],
  ["link expired", LinkExpiredPage, statusCopy.linkExpired],
  ["too many attempts", TooManyAttemptsPage, statusCopy.tooManyAttempts],
  ["something went wrong", WentWrongPage, statusCopy.wentWrong],
  ["not found", NotFound, statusCopy.notFound],
];

describe.each(screens)("the %s screen", (_name, page, copy) => {
  it("is one sentence, as the only heading, and one button", async () => {
    const { container } = render(await page());
    const headings = container.querySelectorAll("h1, h2, h3");
    expect([...headings].map((h) => h.textContent)).toEqual([copy.sentence]);
    const actions = container.querySelectorAll("a, button");
    expect(actions).toHaveLength(1);
    expect(actions[0]?.textContent).toBe(copy.action);
    expect(actions[0]?.getAttribute("href")).toBe(copy.href);
  });
});

it("every status sentence is one sentence", () => {
  for (const { sentence } of Object.values(statusCopy)) {
    expect(sentence.split(/[.!?](?:\s|$)/).filter(Boolean)).toHaveLength(1);
  }
});

it("the error boundary's one button asks the server for the page again, then re-renders it", () => {
  const reset = vi.fn();
  const { container } = render(<ErrorPage error={new Error("x")} reset={reset} />);
  expect(container.querySelector("h1")?.textContent).toBe(statusCopy.wentWrong.sentence);
  const actions = container.querySelectorAll("a, button");
  expect(actions).toHaveLength(1);
  fireEvent.click(actions[0] as Element);
  expect(router.refresh).toHaveBeenCalledOnce();
  expect(reset).toHaveBeenCalledOnce();
});
