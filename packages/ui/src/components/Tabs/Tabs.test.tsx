import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pickTab, Tabs } from "./Tabs";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const TABS = [
  { id: "profile", label: "Profile", href: "/brands/b1?tab=profile" },
  { id: "markets", label: "Markets", href: "/brands/b1?tab=markets" },
  { id: "users", label: "Users", href: "/brands/b1?tab=users" },
];

describe("Tabs", () => {
  it("is a named nav of links, each to its own address", () => {
    render(<Tabs label="Brand sections" tabs={TABS} current="profile" />);
    const nav = screen.getByRole("navigation", { name: "Brand sections" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(TABS.map((t) => t.href));
  });

  it("marks the open tab, and only it", () => {
    render(<Tabs label="Brand sections" tabs={TABS} current="markets" />);
    expect(screen.getByRole("link", { name: "Markets" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Profile" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Users" })).not.toHaveAttribute("aria-current");
  });

  it("uses the framework's link when given one", () => {
    const Link = (props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
      <a data-framework-link="" {...props} />
    );
    render(<Tabs label="Brand sections" tabs={TABS} current="profile" link={Link} />);
    for (const link of screen.getAllByRole("link"))
      expect(link).toHaveAttribute("data-framework-link");
  });

  it("stays on one line, with 44 px targets", () => {
    render(<Tabs label="Brand sections" tabs={TABS} current="profile" />);
    const row = screen.getByRole("list");
    expect(row).toHaveClass("overflow-x-auto", "whitespace-nowrap");
    expect(row.className).not.toContain("flex-wrap");
    for (const link of screen.getAllByRole("link")) expect(link.className).toContain("min-h-11");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Tabs label="Brand sections" tabs={TABS} current="users" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("a row that doesn't fit", () => {
  /** jsdom lays nothing out: a row of 300 px with 600 px of links, each 200 px wide. */
  const narrow = (dir: "ltr" | "rtl" = "ltr") => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(600);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const row = this.closest("ul") as HTMLElement;
      const n = Array.from(row.querySelectorAll("a")).indexOf(this as HTMLAnchorElement);
      if (n < 0) return new DOMRect(0, 0, 300, 44);
      const x = dir === "ltr" ? n * 200 : 100 - n * 200;
      return new DOMRect(x - row.scrollLeft, 0, 200, 44);
    });
  };
  const arrows = () =>
    Array.from(document.querySelectorAll("button")).map((b) =>
      b.className.includes("left-0") ? "left" : "right",
    );
  const row = () => screen.getByRole("list");

  it("brings the open tab in, and says on which side there is more", () => {
    narrow();
    const { rerender } = render(<Tabs label="Brand sections" tabs={TABS} current="profile" />);
    expect(row().scrollLeft).toBeLessThanOrEqual(0);
    row().scrollLeft = 0;
    fireEvent.scroll(row());
    expect(arrows()).toEqual(["right"]);
    rerender(<Tabs label="Brand sections" tabs={TABS} current="markets" />);
    expect(row().scrollLeft).toBe(150);
    expect(arrows()).toEqual(["left", "right"]);
  });

  it("leaves the row where the person put it while the same tab is open", () => {
    narrow();
    const { rerender } = render(<Tabs label="Brand sections" tabs={TABS} current="markets" />);
    row().scrollLeft = 300;
    fireEvent.scroll(row());
    expect(arrows()).toEqual(["left"]);
    rerender(<Tabs label="Brand sections" tabs={[...TABS]} current="markets" />);
    expect(row().scrollLeft).toBe(300);
  });

  it("moves with an arrow, which only a finger or a mouse is given", () => {
    narrow();
    render(<Tabs label="Brand sections" tabs={TABS} current="markets" />);
    expect(screen.queryByRole("button")).toBeNull();
    const right = document.querySelector("button.right-0") as HTMLButtonElement;
    expect(right.tabIndex).toBe(-1);
    fireEvent.click(right);
    expect(row().scrollLeft).toBe(354);
  });

  it("knows its sides from right to left too", () => {
    narrow("rtl");
    render(
      <div dir="rtl" style={{ direction: "rtl" }}>
        <Tabs label="Brand sections" tabs={TABS} current="markets" />
      </div>,
    );
    row().style.direction = "rtl";
    row().scrollLeft = -300;
    fireEvent.scroll(row());
    expect(arrows()).toEqual(["right"]);
  });

  it("has no axe violations with its arrows", async () => {
    narrow();
    const { container } = render(<Tabs label="Brand sections" tabs={TABS} current="markets" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("pickTab", () => {
  const ids = ["profile", "markets", "users"];

  it.each([
    ["markets", "markets"],
    ["users", "users"],
    [undefined, "profile"],
    ["", "profile"],
    ["MARKETS", "profile"],
    ["../x", "profile"],
    [["markets"], "profile"],
  ])("picks %j as %j", (value, expected) => {
    expect(pickTab(value, ids)).toBe(expected);
  });

  it("takes another fallback", () => {
    expect(pickTab("nope", ids, "users")).toBe("users");
  });

  it("refuses an empty list", () => {
    expect(() => pickTab("x", [])).toThrow();
  });
});
