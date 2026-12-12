import type { Meta, StoryObj } from "@storybook/react-vite";
import { HelpTip } from "./HelpTip";

const meta = {
  title: "Admin/HelpTip",
  component: HelpTip,
  args: {
    label: "About sessions today",
    children: "Visits that opened at least one page today, in the market you chose.",
  },
  parameters: { themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof HelpTip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Beside a label, as the KPI card and the top bar use it. */
export const BesideALabel: Story = {
  render: (args) => (
    <p className="text-admin-ink-muted flex items-center gap-1 text-xs font-semibold uppercase">
      Sessions today <HelpTip {...args} />
    </p>
  ),
};

/** The admin's dark theme. */
export const Dark: Story = {
  parameters: { themes: { themeOverride: "Admin dark" } },
};
