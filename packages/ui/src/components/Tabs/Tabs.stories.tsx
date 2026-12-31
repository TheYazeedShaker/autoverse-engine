import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tabs } from "./Tabs";

const TABS = [
  { id: "profile", label: "Profile", href: "?tab=profile" },
  { id: "markets", label: "Markets", href: "?tab=markets" },
  { id: "plan", label: "Plan and features", href: "?tab=plan" },
  { id: "users", label: "Users", href: "?tab=users" },
  { id: "changes", label: "Changes", href: "?tab=changes" },
];

const meta = {
  title: "Admin/Tabs",
  component: Tabs,
  args: { label: "Brand sections", tabs: TABS, current: "markets" },
  parameters: { layout: "padded", themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The open tab comes from the URL (pickTab), and each tab is a link to its own address. */
export const Default: Story = {};

/** On a phone the tabs stay on one line: the row scrolls sideways, the open tab is in view, arrows say there is more. */
export const Phone: Story = {
  args: { current: "users" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

/** The admin's dark theme. */
export const Dark: Story = {
  parameters: { themes: { themeOverride: "Admin dark" } },
};
