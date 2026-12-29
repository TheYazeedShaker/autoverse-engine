// @vitest-environment jsdom
// The Overview's parts (A6): the list and the refresh button.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { overviewCopy as copy } from "../../lib/overview/copy";
import type { TodoLine } from "../../lib/overview/todo";
import { RefreshButton } from "./refresh-button";
import { YourList } from "./your-list";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/form", () => ({
  default: ({ action, ...props }: { action: string }) => <form action={action} {...props} />,
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(cleanup);

const LINE: TodoLine = {
  key: "price",
  count: 3,
  title: "Cars without a price",
  detail: "2 have a price",
  href: "/catalogue?need=price",
};

describe("YourList", () => {
  it("is one link for each thing to do, under how many there are", () => {
    render(<YourList role="sales" mine="sales" lines={[LINE]} failed={[]} />);
    expect(screen.getByText("1 thing needs you today")).toBeTruthy();
    const link = screen.getByRole("link", { name: /3\s*Cars without a price/ });
    expect(link.getAttribute("href")).toBe("/catalogue?need=price");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("lets only an owner see another role's, and says whose it is", () => {
    render(<YourList role="sales" mine="superadmin" lines={[LINE]} failed={[]} />);
    expect(screen.getByRole("region", { name: copy.list.titleAs("Sales") })).toBeTruthy();
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: copy.as.label }).value).toBe(
      "sales",
    );
  });

  it("tells done, no list and not read apart", () => {
    render(<YourList role="sales" mine="sales" lines={[]} failed={[]} />);
    expect(screen.getByText(copy.list.clear)).toBeTruthy();
    cleanup();
    render(<YourList role="hr" mine="hr" lines={[]} failed={[]} />);
    expect(screen.getByText(copy.list.none)).toBeTruthy();
    cleanup();
    render(<YourList role="sales" mine="sales" lines={[]} failed={["leads"]} />);
    expect(screen.getByRole("status").textContent).toBe(copy.list.failed(["leads"]));
    expect(screen.queryByText(copy.list.clear)).toBeNull();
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
