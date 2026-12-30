import { z } from "zod";
import { isPlatformRole } from "../../lib/auth/roles";
import { ACCESS, COUNTED, GROUPS, WEBSITE } from "./model";

// What the Links page's actions take. The form checks the same by hand: Zod would be most of what the page
// loads. admin-mutate and the database check it again.

const words = (most: number) => z.string().trim().min(1).max(most);

export const SaveLink = z.strictObject({
  id: z.guid().nullable(),
  group: z.enum(GROUPS),
  name: words(80),
  purpose: words(200),
  audience: words(80),
  languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(20),
  url: words(500).regex(WEBSITE),
  access: z.enum(ACCESS),
  offline: z.boolean(),
  roles: z.array(z.string().refine(isPlatformRole)).min(1).max(10).nullable(),
  counted_as: z.enum(COUNTED).nullable(),
  after: z.union([z.literal("first"), z.guid()]).nullable(),
  /** The time the read gave, exactly: the database compares it. */
  expected_updated_at: z.iso.datetime({ offset: true }).nullable(),
});
export type SaveLink = z.output<typeof SaveLink>;

export const HideLink = z.strictObject({
  id: z.guid(),
  hidden: z.boolean(),
  expected_updated_at: z.iso.datetime({ offset: true }),
});
export type HideLink = z.output<typeof HideLink>;
