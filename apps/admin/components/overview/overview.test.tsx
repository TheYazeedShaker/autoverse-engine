// @vitest-environment jsdom
// The Overview's parts (A6): the KPI row's states and the refresh button.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewCard } from "../../lib/overview/cards";
import { overviewCopy as copy } from "../../lib/overview/copy";
import { KpiRow, KpiRowLoading } from "./kpi-row";
import { RefreshButton } from "./refresh-button";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(cleanup);

const card = (key: OverviewCard["key"], more: Partial<OverviewCard> = {}): OverviewCard => ({
  key,
  label: copy[key].label,
  help: copy[key].help,
  value: "12",
  ...more,
});

describe("KpiRow", () => {
  it("shows each figure under its name, with its help", () => {
    render(<KpiRow cards={[card("opened", { meta: "2 brands" }), card("leads")]} />);
    const row = within(screen.getByRole("region", { name: copy.figures }));
    expect(row.getAllByRole("term")).toHaveLength(2);
    expect(row.getByText("2 brands")).toBeTruthy();
    expect(row.getByRole("button", { name: "About opened today" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says once that some figures couldn't be loaded, beside those that could", () => {
    render(
      <KpiRow
        cards={[card("opened"), card("leads", { value: "—", meta: copy.failed, failed: true })]}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe(copy.someFailed);
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText(copy.failed)).toBeTruthy();
  });

  it("says so in one line when the role has no figures", () => {
    render(<KpiRow cards={[]} />);
    expect(screen.getByText(copy.noneForRole)).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("names the loading state and shows no figure in it", () => {
    render(<KpiRowLoading />);
    expect(screen.getByRole("status").textContent).toBe(copy.loading);
    expect(screen.queryByRole("definition")).toBeNull();
  });
});

describe("RefreshButton", () => {
  it("reads the page again only when pressed", () => {
    vi.useFakeTimers();
    render(<RefreshButton />);
    vi.advanceTimersByTime(10 * 60_000);
    expect(router.refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: copy.refresh }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
