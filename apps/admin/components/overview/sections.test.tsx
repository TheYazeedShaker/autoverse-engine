// @vitest-environment jsdom
// The Overview's changes and alerts (A6): their states.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { overviewCopy as copy } from "../../lib/overview/copy";
import type { Alert } from "../../lib/overview/sections";
import { Alerts, Changes } from "./sections";

afterEach(cleanup);

const now = new Date("2026-01-02T10:00:00Z");
const alert = (id: number, more: Partial<Alert> = {}): Alert => ({
  id,
  at: "2026-01-02T09:48:00Z",
  level: "bad",
  title: `Alert ${id}`,
  body: "What happened.",
  read: false,
  ...more,
});

describe("the alerts", () => {
  const show = (data: Alert[]) => render(<Alerts alerts={{ state: "ok", data }} now={now} />);

  it("shows the newest five, counts all the unread, and says each one's level in words", () => {
    show([1, 2, 3, 4, 5, 6].map((id) => alert(id, id === 2 ? { read: true, level: "info" } : {})));
    const panel = within(screen.getByRole("region", { name: copy.alerts.title }));
    expect(panel.getAllByRole("listitem")).toHaveLength(5);
    expect(panel.getByText("5 unread")).toBeTruthy();
    expect(panel.getAllByRole("listitem")[0]?.textContent).toMatch(/^Urgent, unread: Alert 1/);
    expect(panel.getAllByRole("listitem")[1]?.textContent).toMatch(/^For information: Alert 2/);
    expect(panel.getAllByText("12m ago")).toHaveLength(5);
  });

  it("shows an alert whose words were withheld by its title and time only", () => {
    show([alert(1, { body: null })]);
    expect(screen.getByRole("listitem").textContent).toBe("Urgent, unread: Alert 112m ago");
  });
});

it("both say so when they can't be loaded, or there is nothing", () => {
  const both = (state: { state: "failed" } | { state: "ok"; data: [] }) =>
    render(
      <>
        <Changes changes={state} now={now} />
        <Alerts alerts={state} now={now} />
      </>,
    );
  both({ state: "failed" });
  expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual([
    copy.changes.failed,
    copy.alerts.failed,
  ]);
  cleanup();
  both({ state: "ok", data: [] });
  expect(screen.getByText(copy.changes.empty)).toBeTruthy();
  expect(screen.getByText(copy.alerts.empty)).toBeTruthy();
});
