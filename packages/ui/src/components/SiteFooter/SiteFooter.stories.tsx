import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "../Button";
import { SiteFooter } from "./SiteFooter";

// The foot of every consumer page: headline and calls to action, the brand's words, columns of links,
// and the social links. Whatever the brand hasn't filled in is left out.

const meta = {
  title: "Showroom/SiteFooter",
  component: SiteFooter,
  parameters: { layout: "fullscreen" },
  args: {
    eyebrow: "Demo Motors · Egypt",
    headline: "Choose yours. Drive it this week.",
    brandName: "Demo Motors",
    description: "A made-up brand, with made-up cars, for trying the showroom.",
    columns: [
      {
        id: "models",
        title: "Models",
        links: [
          { label: "Demo SUV", href: "#demo-suv" },
          { label: "Demo EV", href: "#demo-ev" },
        ],
      },
      { id: "places", title: "Showrooms", text: "Cairo · Alexandria", links: [] },
      {
        id: "contact",
        title: "Contact",
        links: [
          { label: "Call", href: "tel:19000", ltrValue: "19000" },
          { label: "hello@demo.example", href: "mailto:hello@demo.example" },
        ],
      },
    ],
    social: [
      { label: "Instagram", href: "https://social.example/demo", external: true },
      { label: "YouTube", href: "https://video.example/demo", external: true },
    ],
    socialLabel: "Social media",
    newTabLabel: "opens in a new tab",
    credit: "Powered by Nmesis",
    actions: (
      <>
        <Button size="lg">Book a test drive</Button>
        <Button asChild size="lg" variant="secondary">
          <a href="https://chat.example/">WhatsApp us</a>
        </Button>
      </>
    ),
  },
} satisfies Meta<typeof SiteFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Arabic: Story = {
  globals: { direction: "rtl" },
  args: {
    eyebrow: "ديمو موتورز · مصر",
    headline: "اختر سيارتك وجرّبها هذا الأسبوع.",
    brandName: "ديمو موتورز",
    description: "علامة وسيارات غير حقيقية لتجربة صالة العرض.",
    columns: [
      { id: "models", title: "الطرازات", links: [{ label: "ديمو إي في", href: "#demo-ev" }] },
      {
        id: "contact",
        title: "تواصل معنا",
        links: [{ label: "اتصل", href: "tel:+20200000000", ltrValue: "+20 2 0000 0000" }],
      },
    ],
    social: [],
    socialLabel: "وسائل التواصل",
    newTabLabel: "يفتح في نافذة جديدة",
    actions: <Button size="lg">احجز تجربة قيادة</Button>,
  },
};

/** A brand that has filled in nothing yet. */
export const Bare: Story = {
  args: { headline: null, description: null, columns: [], social: [], actions: undefined },
};
