import { z } from "zod";

// One change to the website lists, as the page asks for it. The lists are the configurator server's: its
// docs/new-admin.md says what each change does.

export const CHANGES = ["allow", "stop_allowing", "block", "unblock"] as const;
export type Change = (typeof CHANGES)[number];

/** Where a website stood on the two lists when the page was drawn, by its own name on them. */
const Was = z.strictObject({ allowed: z.boolean(), blocked: z.boolean() });

export const WebsiteRequest = z.strictObject({
  change: z.enum(CHANGES),
  website: z.string().min(1).max(253),
  was: Was,
});
export type WebsiteRequest = z.output<typeof WebsiteRequest>;
