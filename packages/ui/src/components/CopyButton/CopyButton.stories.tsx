import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyButton } from "./CopyButton";

const meta = {
  title: "Admin/CopyButton",
  component: CopyButton,
  args: { text: "https://example.test/", label: "Copy link", name: "Copy link for Vela 3" },
  parameters: { layout: "padded", themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof CopyButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The admin's dark theme. */
export const Dark: Story = { parameters: { themes: { themeOverride: "Admin dark" } } };
