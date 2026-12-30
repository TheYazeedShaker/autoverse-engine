import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { describe, expect, it } from "vitest";
import { Skeleton, type SkeletonPart } from "./Skeleton";

const ALL: SkeletonPart[] = ["line", "bar", "figures", "panel", "panels", "cards", "table"];

describe("Skeleton", () => {
  it("says one sentence, and hides every block from a screen reader", () => {
    render(<Skeleton label="Loading the clients…" parts={ALL} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/^Loading the clients…$/);
    expect(status.lastElementChild).toHaveAttribute("aria-hidden", "true");
    expect(status.lastElementChild?.children).toHaveLength(ALL.length);
  });

  it("stands still with reduced motion", () => {
    const { container } = render(<Skeleton label="Loading…" parts={["table"]} />);
    expect(container.querySelector(".animate-pulse")).toHaveClass("motion-reduce:animate-none");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Skeleton label="Loading…" parts={ALL} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
