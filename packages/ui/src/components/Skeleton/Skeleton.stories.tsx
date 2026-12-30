import type { Meta, StoryObj } from "@storybook/react-vite";
import { Skeleton } from "./Skeleton";

const meta = {
  title: "Admin/Skeleton",
  component: Skeleton,
  args: { label: "Loading the clients…", parts: ["figures", "table"] },
  parameters: { layout: "padded", themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FiguresAndTable: Story = {};

export const EveryPart: Story = {
  args: { parts: ["line", "bar", "figures", "panel", "panels", "cards", "table"] },
};

/** The admin's dark theme. */
export const Dark: Story = {
  parameters: { themes: { themeOverride: "Admin dark" } },
};
