// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ActionResult } from "../lib/action-result";
import { ConfirmAction } from "./confirm-action";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), unstable_rethrow: () => {} }));
afterEach(() => {
  cleanup();
  refresh.mockClear();
});

function ask(action: () => Promise<ActionResult>) {
  const [onClose, onDone] = [vi.fn(), vi.fn()];
  render(
    <ConfirmAction
      title="Remove it?"
      consequence="It goes."
      label="Remove"
      unconfirmed="We don't know."
      action={action}
      opener={null}
      onClose={onClose}
      onDone={onDone}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  return { onClose, onDone };
}

it("can't be closed while it runs, and says it is done only when it is", async () => {
  let answer = (_: ActionResult) => {};
  const { onClose, onDone } = ask(() => new Promise((done) => (answer = done)));
  const dialog = screen.getByRole("alertdialog", { name: "Remove it?" });
  await waitFor(() =>
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Cancel" }).disabled).toBe(true),
  );
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
  expect(onDone).not.toHaveBeenCalled();
  answer({ kind: "done" });
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
});

it("refused: says why, and can be tried again", async () => {
  const { onDone } = ask(async () => ({ kind: "refused", message: "Not now." }));
  await screen.findByText("Not now.");
  expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
  expect(onDone).not.toHaveBeenCalled();
});

it("a lost answer: says nobody knows, offers no second try, and reads the page again", async () => {
  ask(() => Promise.reject(new Error("offline")));
  await screen.findByText("We don't know.");
  expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  expect(refresh).toHaveBeenCalledOnce();
});
