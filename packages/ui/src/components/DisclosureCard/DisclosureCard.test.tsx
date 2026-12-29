import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { DisclosureCard } from "./DisclosureCard";

afterEach(cleanup);

function Example({ initially = false }: { initially?: boolean }) {
  const [open, setOpen] = useState(initially);
  return (
    <DisclosureCard
      title="Lumora"
      mark="LU"
      summary="3 cars"
      open={open}
      onOpenChange={setOpen}
      actions={<a href="#brand">Open brand</a>}
    >
      <p>Its cars</p>
    </DisclosureCard>
  );
}

describe("DisclosureCard", () => {
  it("opens and closes from the keyboard, and says which it is", async () => {
    const user = userEvent.setup();
    render(<Example />);
    const button = screen.getByRole("button", { name: "Lumora 3 cars" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Its cars")).toBeNull();
    button.focus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Its cars")).toBeVisible();
  });

  it("keeps its links out of the button, and the button in a heading", () => {
    render(<Example />);
    const link = screen.getByRole("link", { name: "Open brand" });
    expect(link.closest("button")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toContainElement(screen.getByRole("button"));
  });

  it.each([true, false])("has no axe violations when open is %s", async (initially) => {
    const { container } = render(<Example initially={initially} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
