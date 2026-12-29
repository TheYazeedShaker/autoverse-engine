import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { DisclosureCard, type DisclosureCardProps } from "./DisclosureCard";

function Stateful(props: DisclosureCardProps) {
  const [open, setOpen] = useState(props.open);
  return <DisclosureCard {...props} open={open} onOpenChange={setOpen} />;
}

const meta = {
  title: "Admin/DisclosureCard",
  component: DisclosureCard,
  args: {
    title: "Lumora",
    mark: "LU",
    summary: "3 cars · 1,240 used it",
    open: true,
    onOpenChange: () => {},
    actions: (
      <a href="#brand" className="flex min-h-11 items-center underline underline-offset-4">
        Open brand
      </a>
    ),
    children: <p className="px-4 py-4">The section&apos;s own content.</p>,
  },
  render: (args) => <Stateful {...args} />,
  parameters: { layout: "padded", themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof DisclosureCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const Closed: Story = { args: { open: false } };

/** The admin's dark theme. */
export const Dark: Story = { parameters: { themes: { themeOverride: "Admin dark" } } };
