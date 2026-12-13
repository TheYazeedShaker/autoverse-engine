import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import { afterEach, describe, expect, it } from "vitest";
import { Stepper, type Step } from "./Stepper";

afterEach(cleanup);

const STEPS: Step[] = [
  { id: "upload", label: "Upload", status: "done" },
  { id: "render", label: "Render", status: "current" },
  { id: "content", label: "Content", status: "locked" },
];

const item = (name: RegExp) =>
  screen.getAllByRole("listitem").find((li) => name.test(li.textContent ?? ""))!;

describe("Stepper", () => {
  it("is a named, ordered list of the steps", () => {
    render(<Stepper label="Pipeline" steps={STEPS} />);
    const list = screen.getByRole("list", { name: "Pipeline" });
    expect(list.tagName).toBe("OL");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });

  it("says each step's status in words", () => {
    render(<Stepper label="Pipeline" steps={STEPS} />);
    expect(item(/Upload/)).toHaveTextContent("Upload, done");
    expect(item(/Render/)).toHaveTextContent("Render, current step");
    expect(item(/Content/)).toHaveTextContent("Content, locked");
  });

  it("marks only the current step with aria-current", () => {
    render(<Stepper label="Pipeline" steps={STEPS} />);
    expect(item(/Render/)).toHaveAttribute("aria-current", "step");
    expect(item(/Upload/)).not.toHaveAttribute("aria-current");
    expect(item(/Content/)).not.toHaveAttribute("aria-current");
  });

  it("shows a tick for done, the number for current, a lock for locked", () => {
    const { container } = render(<Stepper label="Pipeline" steps={STEPS} />);
    const [done, current, locked] = container.querySelectorAll("li");
    expect(done!.querySelector(".lucide-check")).not.toBeNull();
    expect(current!.textContent).toContain("2");
    expect(current!.querySelector("svg")).toBeNull();
    expect(locked!.querySelector(".lucide-lock")).not.toBeNull();
  });

  it("never shows a locked step as done, even after done ones", () => {
    const steps: Step[] = [
      { id: "upload", label: "Upload", status: "done" },
      { id: "render", label: "Render", status: "done" },
      { id: "content", label: "Content", status: "locked" },
      { id: "approve", label: "Approve", status: "locked" },
    ];
    const { container } = render(<Stepper label="Pipeline" steps={steps} />);
    const items = [...container.querySelectorAll("li")];
    expect(items.map((li) => li.querySelector(".lucide-check") !== null)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    for (const li of items.slice(2)) {
      expect(li.querySelector(".lucide-lock")).not.toBeNull();
      expect(li.textContent).toContain("locked");
      expect(li.textContent).not.toContain("done");
    }
  });

  it("has no axe violations", async () => {
    const { container } = render(<Stepper label="Pipeline" steps={STEPS} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
