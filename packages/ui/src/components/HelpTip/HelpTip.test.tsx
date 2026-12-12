import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { afterEach, describe, expect, it } from "vitest";
import { HelpTip } from "./HelpTip";

// The tooltip is portaled to <body>, outside the test's container: each test starts from a clean body.
afterEach(cleanup);

describe("HelpTip", () => {
  it("is a named button, with the help hidden until asked for", () => {
    render(<HelpTip label="About sessions">Visits that opened a page.</HelpTip>);
    expect(screen.getByRole("button", { name: "About sessions" })).toBeInTheDocument();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens on a tap (a touch screen has no hover), and Escape closes it", async () => {
    const user = userEvent.setup();
    render(<HelpTip label="About sessions">Visits that opened a page.</HelpTip>);
    await user.click(screen.getByRole("button", { name: "About sessions" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Visits that opened a page.");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens on keyboard focus", async () => {
    render(<HelpTip label="About leads">New leads today.</HelpTip>);
    act(() => screen.getByRole("button", { name: "About leads" }).focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent("New leads today.");
  });

  it("is a 44 px tap target", () => {
    const { container } = render(<HelpTip label="About sessions">Help.</HelpTip>);
    expect(within(container).getByRole("button").className).toContain("size-11");
  });

  it("has no axe violations, closed and open", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <HelpTip label="About sessions">Visits that opened a page.</HelpTip>,
    );
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button"));
    await screen.findByRole("tooltip");
    // The open tooltip is portaled to <body>; "region" (a best practice: content inside landmarks)
    // doesn't apply to a test page with no landmarks at all.
    expect(
      await axe(document.body, { rules: { region: { enabled: false } } }),
    ).toHaveNoViolations();
  });
});
