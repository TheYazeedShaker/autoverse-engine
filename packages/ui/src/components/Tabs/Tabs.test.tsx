import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { pickTab, Tabs } from "./Tabs";

afterEach(cleanup);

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

  it("wraps instead of scrolling sideways, with 44 px targets", () => {
    render(<Tabs label="Brand sections" tabs={TABS} current="profile" />);
    expect(screen.getByRole("list").className).toContain("flex-wrap");
    for (const link of screen.getAllByRole("link")) expect(link.className).toContain("min-h-11");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Tabs label="Brand sections" tabs={TABS} current="users" />);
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
