import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import { afterEach, describe, expect, it } from "vitest";
import { SiteFooter, type SiteFooterProps } from "./SiteFooter";

afterEach(cleanup);

const props: SiteFooterProps = {
  eyebrow: "Demo Motors · Egypt",
  headline: "Choose yours.",
  brandName: "Demo Motors",
  description: "A made-up brand.",
  columns: [
    { id: "models", title: "Models", links: [{ label: "Demo SUV", href: "#demo-suv" }] },
    { id: "places", title: "Showrooms", text: "Cairo", links: [] },
    {
      id: "contact",
      title: "Contact",
      links: [{ label: "Call", href: "tel:19000", ltrValue: "19000" }],
    },
  ],
  social: [{ label: "Instagram", href: "https://social.example/demo", external: true }],
  socialLabel: "Social media",
  newTabLabel: "opens in a new tab",
  credit: "Powered by Nmesis",
  actions: <button type="button">Book a test drive</button>,
};

describe("SiteFooter", () => {
  it("is the page's footer: headline, calls to action, columns and social links", async () => {
    const { container } = render(<SiteFooter {...props} />);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("heading", { level: 2 })).toHaveTextContent("Choose yours.");
    expect(within(footer).getByRole("button", { name: "Book a test drive" })).toBeInTheDocument();
    const models = within(footer).getByRole("list", { name: "Models" });
    expect(within(models).getByRole("link", { name: "Demo SUV" })).toHaveAttribute(
      "href",
      "#demo-suv",
    );
    expect(within(footer).getByText("Cairo")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("opens an outside link in a new tab, says so, and gives it nothing of the page", () => {
    render(<SiteFooter {...props} />);
    const link = screen.getByRole("link", { name: "Instagram (opens in a new tab)" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Call 19000" })).not.toHaveAttribute("target");
  });

  it("keeps a number left to right in Arabic", () => {
    render(
      <div dir="rtl">
        <SiteFooter {...props} />
      </div>,
    );
    expect(screen.getByText("19000")).toHaveAttribute("dir", "ltr");
  });

  it("leaves out whatever the brand hasn't filled in, with its heading", async () => {
    const { container } = render(
      <SiteFooter
        {...props}
        headline={null}
        description={null}
        columns={[{ id: "models", title: "Models", links: [] }]}
        social={[]}
        actions={undefined}
      />,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText("Demo Motors")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
