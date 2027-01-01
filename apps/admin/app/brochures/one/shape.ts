import { z } from "zod";

// One brochure's page as the database has it (public.admin_brochure, 20261231500000_brochure_publish.sql), and as the
// configurator server says it would go out now (its docs/new-admin.md, /api/internal/brochure).

const moment = z.string().refine((at) => !Number.isNaN(Date.parse(at)));

export const ACTIONS = ["publish", "put_back", "earlier_page", "offline"] as const;
export type BrochureAction = (typeof ACTIONS)[number];

const Step = z.object({
  action: z.enum(ACTIONS),
  at: moment,
  by: z.string().nullable(),
  /** What can be put back; null for a page taken down. */
  version: z.number().int().nullable(),
  /** For a version that was put back: when it was first published. */
  from_at: moment.nullable(),
  current: z.boolean(),
});
export type Step = z.output<typeof Step>;

export const Stored = z.object({
  page: z.object({
    /** none: never published from an admin. earlier_page: the brochure site's own page shows, if it has one. */
    state: z.enum(["none", "published", "earlier_page", "offline"]),
    published_at: moment.nullable(),
    taken_down_at: moment.nullable(),
    page_brand: z.string().nullable(),
    updated_at: moment.nullable(),
  }),
  can_publish: z.boolean(),
  needs_agreement: z.boolean(),
  /** Only the owner and operations get it. */
  agreement: z
    .object({ agreed_by: z.string(), agreed_on: z.string(), kept_at: z.string() })
    .nullable(),
  under_way: z
    .object({ action: z.enum(ACTIONS), asked_at: moment, by: z.string().nullable() })
    .nullable(),
  history: z.array(Step),
});
export type Stored = z.output<typeof Stored>;

/** What the page says about buying the car, which isn't written in the brochure itself. */
const OnPage = z.object({
  coming_soon: z.boolean(),
  says: z.array(z.string()),
  button: z.string().nullable(),
  currency: z.string().nullable(),
  prices: z.array(z.object({ trim: z.string(), amount: z.number().nullable() })),
});
export type OnPage = z.output<typeof OnPage>;

export const Draft = z.object({
  name: z.string(),
  page_brand: z.string().nullable(),
  changed_at: moment.nullable(),
  /** Why it can't go out, in sentences. */
  problems: z.array(z.string()),
  /** Worth knowing; they don't stop it. */
  notes: z.array(z.string()),
  /** null: the showcase's prices couldn't be read. */
  on_page: OnPage.nullable(),
  /** Of the page and what it says about buying; null when it can't be published. */
  fingerprint: z
    .string()
    .regex(/^[0-9a-f]{32}$/)
    .nullable(),
  can_preview: z.boolean(),
  /** The setting over there: publishing has moved to this admin. */
  can_publish: z.boolean(),
});
export type Draft = z.output<typeof Draft>;
