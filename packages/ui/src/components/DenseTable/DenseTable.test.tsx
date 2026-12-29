import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { afterEach, describe, expect, it } from "vitest";
import { DenseTable, type DenseColumn, type DenseTableProps } from "./DenseTable";

afterEach(cleanup);

interface Row {
  id: string;
  name: string;
  leads: number;
}

const rows = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `r${i + 1}`,
    name: `Fixture ${i + 1}`,
    leads: i * 3,
  }));

const COLUMNS: DenseColumn<Row>[] = [
  { key: "name", header: "Name", cell: (r) => r.name, searchText: (r) => r.name },
  { key: "leads", header: "Leads", kind: "number", cell: (r) => r.leads },
];

function setup(props: Partial<DenseTableProps<Row>> = {}) {
  const user = userEvent.setup();
  const utils = render(
    <DenseTable<Row>
      title="Fixtures"
      rows={rows(43)}
      columns={COLUMNS}
      rowKey={(r) => r.id}
      empty="No fixtures yet."
      search={{ label: "Search fixtures", noMatches: "Nothing matches." }}
      rowActions={(r) => <button type="button">Open {r.name}</button>}
      {...props}
    />,
  );
  return { user, ...utils };
}

/** The body rows of the table rendering (the card list holds the same rows for phones). */
const bodyRows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("DenseTable", () => {
  it("pages at 20 rows and says which", async () => {
    const { user } = setup();
    expect(bodyRows()).toHaveLength(20);
    expect(screen.getByText("Showing 1–20 of 43")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Showing 21–40 of 43")).toBeInTheDocument();
    expect(bodyRows()[0]).toHaveTextContent("Fixture 21");

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Showing 41–43 of 43")).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("shows no page buttons when one page holds every row", () => {
    setup({ rows: rows(5) });
    expect(screen.getByText("Showing 1–5 of 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
  });

  it("searches the searchable columns, whatever the case, from the first page", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Next page" }));
    await user.type(screen.getByRole("searchbox", { name: "Search fixtures" }), "fixture 4");
    // "Fixture 4" and "Fixture 40" … "Fixture 43".
    expect(screen.getByText("Showing 1–5 of 5")).toBeInTheDocument();
    expect(bodyRows().map((r) => within(r).getByRole("rowheader").textContent)).toEqual([
      "Fixture 4",
      "Fixture 40",
      "Fixture 41",
      "Fixture 42",
      "Fixture 43",
    ]);
  });

  it("says so in one line when nothing matches, and shows no table", async () => {
    const { user } = setup();
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("Nothing matches.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/^Showing/)).toBeNull();
  });

  it("is one line when there are no rows at all", () => {
    setup({ rows: [] });
    expect(screen.getByText("No fixtures yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("puts text left and numbers right in tabular figures, actions last", () => {
    setup();
    const [name, leads, actions] = within(screen.getByRole("table")).getAllByRole("columnheader");
    expect(name).toHaveTextContent("Name");
    expect(name!.className).toContain("text-start");
    expect(leads!.className).toContain("text-end");
    expect(leads!.className).toContain("tabular-nums");
    expect(actions).toHaveTextContent("Actions");
    const firstRow = bodyRows()[0]!;
    const cells = within(firstRow).getAllByRole("cell");
    expect(cells[0]!.className).toContain("tabular-nums");
    expect(within(cells[1]!).getByRole("button", { name: "Open Fixture 1" })).toBeInTheDocument();
  });

  it("keeps its header row in view (sticky, under the page's top bar)", () => {
    setup();
    for (const th of within(screen.getByRole("table")).getAllByRole("columnheader"))
      expect(th.className).toMatch(/sticky top-\[var\(--av-sticky-top,0\)\]/);
  });

  it("is a table from 768 px and compact cards below, never both", () => {
    setup();
    const table = screen.getByRole("table").className.split(" ");
    expect(table).toEqual(expect.arrayContaining(["hidden", "md:table"]));
    const cards = screen.getByRole("list", { name: "Fixtures" });
    expect(cards.className).toContain("md:hidden");
    expect(within(cards).getAllByRole("listitem")).toHaveLength(20);
    // Each card names every column beside its value.
    expect(within(cards).getAllByText("Leads")).toHaveLength(20);
  });

  it("can leave its title and its footer to the page around it", () => {
    setup({ rows: rows(3), titleHidden: true, footer: "paged", search: undefined });
    expect(screen.getByRole("region", { name: "Fixtures" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Fixtures" })).toHaveClass("sr-only");
    expect(screen.queryByText(/^Showing/)).toBeNull();
    cleanup();
    setup({ footer: "paged" });
    expect(screen.getByText("Showing 1–20 of 43")).toBeInTheDocument();
  });

  it("has no axe violations, with rows and when empty", async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
    cleanup();
    const empty = setup({ rows: [] });
    expect(await axe(empty.container)).toHaveNoViolations();
  });
});
