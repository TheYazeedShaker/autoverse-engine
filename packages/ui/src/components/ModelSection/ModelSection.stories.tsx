import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "../Button";
import { VehicleCard, type VehicleCardProps } from "../VehicleCard";
import { ModelSection } from "./ModelSection";

// A model's block: header band + its trim cards in the range grid, at most 3 per row, the column count
// set by the card's minimum width (spec §5.6, ADR 0021). Cards are never
// stretched: one or two cards keep a single column's width, start-aligned in the reading direction.

const trim = (title: string, price: string): VehicleCardProps => ({
  year: "2026",
  badge: "EV",
  title,
  attributes: [
    { icon: "fuel", label: "Electric" },
    { icon: "drive", label: "AWD" },
    { icon: "transmission", label: "Single-speed" },
  ],
  image: null,
  imagePlaceholderLabel: "Image coming soon",
  highlightsLabel: "Technical highlights",
  stats: [
    { icon: "accel", value: "4.9", unit: "s", label: "0–100 km/h" },
    { icon: "power", value: "500", unit: "hp", label: "Power" },
    { icon: "top-speed", value: "210", unit: "km/h", label: "Top speed" },
  ],
  details: [
    { icon: "battery", label: "Electric range", value: "480 km" },
    { icon: "seats", label: "Seating capacity", value: "5 seats" },
  ],
  configure: { label: "Configure", href: "#configure" },
  explore: { label: "Explore in detail", href: "#explore" },
  price: { label: "From", value: price },
});

const meta = {
  title: "Showroom/ModelSection",
  component: ModelSection,
  parameters: { layout: "padded" },
  args: {
    id: "aurora-gt",
    name: "Aurora GT",
    descriptor: "SUV · Electric · AWD",
    price: "From EGP 3,900,000",
    children: null,
  },
} satisfies Meta<typeof ModelSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TwoTrims: Story = {
  render: (args) => (
    <ModelSection {...args}>
      <VehicleCard {...trim("Aurora GT Long Range", "EGP 3,900,000")} />
      <VehicleCard {...trim("Aurora GT Performance", "EGP 4,400,000")} />
    </ModelSection>
  ),
};

/** A narrow phone with a long price line and an action: the line wraps, and the action drops under
 *  the header when the longest word no longer fits beside it. */
export const NarrowWithAction: Story = {
  args: {
    descriptor: "SUV · Electric · AWD · Expected specification",
    price: "Coming soon · Price to be announced",
    action: (
      <Button variant="ghost" size="sm">
        Register your interest
      </Button>
    ),
  },
  render: (args) => (
    <div className="max-w-80">
      <ModelSection {...args}>
        <VehicleCard {...trim("Aurora GT", "EGP 3,900,000")} />
      </ModelSection>
    </div>
  ),
};

/** One trim still gets its section, and its card keeps one column's width. */
export const OneTrim: Story = {
  render: (args) => (
    <ModelSection {...args}>
      <VehicleCard {...trim("Aurora GT Long Range", "EGP 3,900,000")} />
    </ModelSection>
  ),
};

export const ThreeTrims: Story = {
  render: (args) => (
    <ModelSection {...args}>
      <VehicleCard {...trim("Aurora GT Standard", "EGP 3,400,000")} />
      <VehicleCard {...trim("Aurora GT Long Range", "EGP 3,900,000")} />
      <VehicleCard {...trim("Aurora GT Performance", "EGP 4,400,000")} />
    </ModelSection>
  ),
};

export const Collapsed: Story = {
  args: { defaultOpen: false },
  render: (args) => (
    <ModelSection {...args}>
      <VehicleCard {...trim("Aurora GT Long Range", "EGP 3,900,000")} />
    </ModelSection>
  ),
};

export const Arabic: Story = {
  globals: { direction: "rtl" },
  args: {
    name: "أورورا جي تي",
    descriptor: "SUV · كهربائي · دفع كلي",
    price: "تبدأ من ٣٬٩٠٠٬٠٠٠ ج.م.",
  },
  render: (args) => (
    <ModelSection {...args}>
      <VehicleCard {...trim("أورورا جي تي", "٣٬٩٠٠٬٠٠٠ ج.م.")} />
    </ModelSection>
  ),
};
