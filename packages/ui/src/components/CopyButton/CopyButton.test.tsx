import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyButton } from "./CopyButton";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const button = (
  <CopyButton text="https://example.test/a b/" label="Copy link" name="Copy link for Vela 3" />
);

describe("CopyButton", () => {
  it("copies the text exactly, and says so", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(button);
    await user.click(screen.getByRole("button", { name: "Copy link for Vela 3" }));
    expect(write).toHaveBeenCalledWith("https://example.test/a b/");
    expect(screen.getByRole("status")).toHaveTextContent("Copied");
    expect(screen.getByRole("button", { name: "Copied" })).toBeVisible();
  });

  it("says when the browser refused", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    render(button);
    await user.click(screen.getByRole("button"));
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't copy");
  });

  it("has no axe violations", async () => {
    const { container } = render(button);
    expect(await axe(container)).toHaveNoViolations();
  });
});
