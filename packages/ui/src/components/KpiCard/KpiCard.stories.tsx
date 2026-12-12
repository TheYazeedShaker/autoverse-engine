import type { Meta, StoryObj } from "@storybook/react-vite";
import { KpiCard } from "./KpiCard";

const meta = {
  title: "Admin/KpiCard",
  component: KpiCard,
  args: { label: "New today", value: "14", meta: "9 test drives · 3 quotes · 2 waitlist" },
  parameters: { layout: "padded", themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof KpiCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Good: Story = {
  args: { label: "Test drives this week", value: "61", meta: "+18% vs last week", tone: "success" },
};

export const NeedsAttention: Story = {
  args: {
    label: "Awaiting first contact",
    value: "5",
    meta: "2 past the 4 h target",
    tone: "error",
  },
};

/** Help in a tooltip beside the name, never a paragraph. */
export const WithHelp: Story = {
  args: {
    label: "Lead to showroom visit",
    value: "37%",
    meta: "30-day rolling",
    help: {
      label: "About lead to showroom visit",
      text: "Leads from the last 30 days that later visited a showroom.",
    },
  },
};

/** A row of cards, laid out by the page with gap: never a card inside a card. */
export const ARow: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard label="New today" value="14" meta="9 test drives · 3 quotes" />
      <KpiCard label="Awaiting first contact" value="5" meta="2 past target" tone="error" />
      <KpiCard label="Test drives this week" value="61" meta="+18% vs last week" tone="success" />
      <KpiCard label="Waitlist" value="212" meta="3 models" tone="warning" />
    </div>
  ),
};

/** The admin's dark theme. */
export const Dark: Story = {
  parameters: { themes: { themeOverride: "Admin dark" } },
};
