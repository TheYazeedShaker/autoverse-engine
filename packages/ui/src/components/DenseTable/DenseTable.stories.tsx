import type { Meta, StoryObj } from "@storybook/react-vite";
import { DenseTable, type DenseColumn } from "./DenseTable";

// Fixture rows only: made-up names and user-assigned market codes, never a real brand or market.
interface BrandRow {
  id: string;
  name: string;
  market: string;
  models: number;
  leads: number;
}

const ROWS: BrandRow[] = Array.from({ length: 43 }, (_, i) => ({
  id: `brand-${i + 1}`,
  name: `Fixture brand ${String(i + 1).padStart(2, "0")}`,
  market: ["QX", "QY", "QZ"][i % 3]!,
  models: ((i * 7) % 12) + 1,
  leads: (i * 37) % 400,
}));

const COLUMNS: DenseColumn<BrandRow>[] = [
  { key: "name", header: "Brand", cell: (r) => r.name, searchText: (r) => r.name },
  { key: "market", header: "Market", cell: (r) => r.market, searchText: (r) => r.market },
  { key: "models", header: "Models", kind: "number", cell: (r) => r.models },
  {
    key: "leads",
    header: "Leads, 30 days",
    kind: "number",
    cell: (r) => r.leads.toLocaleString("en"),
  },
];

const action =
  "border-admin-line-strong hover:bg-admin-well text-dense flex min-h-11 items-center rounded-md border px-3 focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2";

const meta = {
  title: "Admin/DenseTable",
  component: DenseTable<BrandRow>,
  args: {
    title: "Brands",
    rows: ROWS,
    columns: COLUMNS,
    rowKey: (r: BrandRow) => r.id,
    empty: "No brands yet.",
    search: { label: "Search brands", noMatches: "No brand matches your search." },
    rowActions: (r: BrandRow) => (
      <button type="button" className={action} aria-label={`Open ${r.name}`}>
        Open
      </button>
    ),
  },
  parameters: { layout: "padded", themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof DenseTable<BrandRow>>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 43 rows, 20 to a page: "Showing 1–20 of 43". */
export const Default: Story = {};

/** The page's own filter sits at the top of what it filters, beside the search. */
export const WithAFilter: Story = {
  args: {
    filters: (
      <select
        aria-label="Market"
        className="border-admin-line-strong bg-admin-panel text-dense min-h-11 rounded-md border px-3"
        defaultValue="all"
      >
        <option value="all">All markets</option>
        <option value="QX">QX</option>
        <option value="QY">QY</option>
      </select>
    ),
  },
};

/** No rows: one line, nothing else. */
export const Empty: Story = { args: { rows: [] } };

/** Inside a section that already names it. */
export const InASection: Story = {
  args: { rows: ROWS.slice(0, 3), titleHidden: true, footer: "paged", search: undefined },
};

/** One page: no page buttons. */
export const OnePage: Story = { args: { rows: ROWS.slice(0, 6) } };

/** Below 768 px the rows are compact cards: nothing scrolls sideways. */
export const Phone: Story = { parameters: { viewport: { defaultViewport: "mobile1" } } };

/** The admin's dark theme. */
export const Dark: Story = {
  parameters: { themes: { themeOverride: "Admin dark" } },
};
