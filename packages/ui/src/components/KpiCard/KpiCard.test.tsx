import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { afterEach, describe, expect, it } from "vitest";
import { KpiCard } from "./KpiCard";

afterEach(cleanup);

describe("KpiCard", () => {
  it("names the figure and gives it, with its line", () => {
    render(<KpiCard label="New today" value="14" meta="9 test drives" />);
    expect(screen.getByRole("term")).toHaveTextContent("New today");
    const [value, meta] = screen.getAllByRole("definition");
    expect(value).toHaveTextContent("14");
    expect(value!.className).toContain("tabular-nums");
    expect(meta).toHaveTextContent("9 test drives");
  });

  it("leaves the line out when there is none", () => {
    render(<KpiCard label="New today" value="14" />);
    expect(screen.getAllByRole("definition")).toHaveLength(1);
  });

  it.each([
    ["neutral", "text-admin-ink-muted"],
    ["success", "text-admin-success"],
    ["warning", "text-admin-warning"],
    ["error", "text-admin-error"],
  ] as const)("colours a %s line with %s", (tone, cls) => {
    render(<KpiCard label="Leads" value="5" meta="2 past target" tone={tone} />);
    expect(screen.getAllByRole("definition")[1]!.className).toContain(cls);
  });

  it("puts help in a tooltip beside the name", async () => {
    const user = userEvent.setup();
    render(
      <KpiCard
        label="Visits"
        value="37%"
        help={{ label: "About visits", text: "Leads that visited a showroom." }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "About visits" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Leads that visited a showroom.");
  });

  it("has no axe violations, with and without help", async () => {
    const { container } = render(
      <div>
        <KpiCard label="New today" value="14" meta="9 test drives" tone="success" />
        <KpiCard label="Visits" value="37%" help={{ label: "About visits", text: "Help." }} />
      </div>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
