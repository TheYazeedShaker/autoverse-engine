import { z } from "zod";
import { SECTIONS } from "./rules";

// What the two forms may ask for. A save carries only the values that were changed, each with its place
// (rules.ts says which there are); the action puts them into the live settings itself.

const key = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const car = {
  brandKey: key,
  modelKey: key,
  /** The live file the person was looking at. */
  fingerprint: z.string().regex(/^[A-Za-z0-9:_-]{8,128}$/),
  /** The newest version they saw; 0 for none. */
  seen: z.number().int().min(0),
};

export const SettingsRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save"),
    ...car,
    edits: z
      .record(
        z.string().max(200),
        z.union([z.string().max(300), z.number(), z.boolean(), z.null()]),
      )
      .refine((edits) => {
        const places = Object.keys(edits);
        return (
          places.length > 0 &&
          places.length <= 300 &&
          places.every((p) => SECTIONS.some((s) => p === s || p.startsWith(`${s}.`)))
        );
      }),
  }),
  z.strictObject({ action: z.literal("put_back"), ...car, version: z.number().int().min(1) }),
  z.strictObject({ action: z.literal("try_again"), ...car, version: z.number().int().min(1) }),
]);
export type SettingsRequest = z.output<typeof SettingsRequest>;
