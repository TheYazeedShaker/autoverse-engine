// @vitest-environment jsdom
// The Overview's two panels (A6): their states, and that a hidden one leaves nothing behind.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { overviewCopy as copy } from "../../lib/overview/copy";
import type { Alert } from "../../lib/overview/sections";
import { Sections } from "./sections";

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
const hidden = { state: "hidden" } as const;

describe("Sections", () => {
  it("renders nothing when both are hidden, and only the other when one is", () => {
    const { container, rerender } = render(
      <Sections sections={{ alerts: hidden, changes: hidden }} now={now} />,
    );
    expect(container.innerHTML).toBe("");
    rerender(
      <Sections sections={{ alerts: hidden, changes: { state: "ok", data: [] } }} now={now} />,
    );
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(screen.getByText(copy.changes.empty)).toBeTruthy();
  });

  it("shows the newest five alerts, counts all the unread, and says each one's level in words", () => {
    const data = [1, 2, 3, 4, 5, 6].map((id) =>
      alert(id, id === 2 ? { read: true, level: "info" } : {}),
    );
    render(<Sections sections={{ alerts: { state: "ok", data }, changes: hidden }} now={now} />);
    const panel = within(screen.getByRole("region", { name: copy.alerts.title }));
    expect(panel.getAllByRole("listitem")).toHaveLength(5);
    expect(panel.getByText("5 unread")).toBeTruthy();
    expect(panel.getAllByRole("listitem")[0]?.textContent).toMatch(/^Urgent, unread: Alert 1/);
    expect(panel.getAllByRole("listitem")[1]?.textContent).toMatch(/^For information: Alert 2/);
    expect(panel.getAllByText("12m ago")).toHaveLength(5);
  });

  it("shows an alert whose words were withheld by its title and time only", () => {
    const data = [alert(1, { body: null })];
    render(<Sections sections={{ alerts: { state: "ok", data }, changes: hidden }} now={now} />);
    expect(screen.getByRole("listitem").textContent).toBe("Urgent, unread: Alert 112m ago");
  });

  it("says so when either can't be loaded", () => {
    const failed = { state: "failed" } as const;
    render(<Sections sections={{ alerts: failed, changes: failed }} now={now} />);
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual([
      copy.changes.failed,
      copy.alerts.failed,
    ]);
  });
});
