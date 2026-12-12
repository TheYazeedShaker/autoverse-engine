import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stepper, type Step } from "./Stepper";

// The admin pipeline's seven stages (Journey Blueprint): upload → render → configurator ready →
// content → approve → data fill → publish.
const PIPELINE: Step[] = [
  { id: "upload", label: "Upload", status: "done" },
  { id: "render", label: "Render", status: "done" },
  { id: "configurator", label: "Configurator ready", status: "current" },
  { id: "content", label: "Content", status: "locked" },
  { id: "approve", label: "Approve", status: "locked" },
  { id: "data", label: "Data fill", status: "locked" },
  { id: "publish", label: "Publish", status: "locked" },
];

const meta = {
  title: "Admin/Stepper",
  component: Stepper,
  args: { label: "Pipeline", steps: PIPELINE },
  parameters: { layout: "padded", themes: { themeOverride: "Admin light" } },
} satisfies Meta<typeof Stepper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const AllDone: Story = {
  args: { steps: PIPELINE.map((s) => ({ ...s, status: "done" as const })) },
};

export const JustStarted: Story = {
  args: {
    steps: PIPELINE.map((s, i) => ({
      ...s,
      status: i === 0 ? ("current" as const) : ("locked" as const),
    })),
  },
};

/** Below 1024 px the steps run down the page. */
export const Phone: Story = { parameters: { viewport: { defaultViewport: "mobile1" } } };

/** The admin's dark theme. */
export const Dark: Story = {
  parameters: { themes: { themeOverride: "Admin dark" } },
};
