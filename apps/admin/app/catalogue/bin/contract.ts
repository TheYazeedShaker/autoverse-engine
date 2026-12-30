import { z } from "zod";

// What may be asked of the recycle bin, checked before it is sent. The names and inputs are admin-mutate's.

const input = z.strictObject({ entity: z.enum(["brand", "model"]), id: z.guid() });
export const BinRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("soft_delete"), input }),
  z.strictObject({ action: z.literal("restore"), input }),
]);
export type BinRequest = z.output<typeof BinRequest>;

export const BinRows = z.array(
  z.object({
    id: z.string(),
    brand_id: z.string(),
    slug: z.string(),
    label: z.string(),
    deleted_at: z.string(),
    archived_at: z.string().nullable(),
    purge_after: z.string().nullable(),
  }),
);
export type BinRow = z.output<typeof BinRows>[number];
