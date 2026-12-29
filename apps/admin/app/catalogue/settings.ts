import { z } from "zod";

// What the settings tab shows of the configurator's own document. The document is the configurator
// server's, so anything missing or of another shape is left out rather than failing the page.

const word = z.string().min(1).optional().catch(undefined);
const count = z.number().optional().catch(undefined);
/** The items that can be read; the others are left out. */
const list = <T>(item: z.ZodType<T>) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((items) =>
      items.flatMap((i) => {
        const read = item.safeParse(i);
        return read.success ? [read.data] : [];
      }),
    );

const SettingsDocument = z.object({
  model: z.object({ totalFrames: count }).catch({}),
  lightings: list(z.object({ label: z.string() })),
  dayNight: z.unknown().optional(),
  defaults: z
    .object({ gradeId: word, colorId: word, interiorId: word, frameIndex: count })
    .catch({}),
  ui: z.record(z.string(), z.unknown()).catch({}),
  interactions: list(
    z.object({
      id: z.string(),
      label: z.string(),
      totalFrames: count,
      framesPerSecond: count,
      visibleRange: z.tuple([z.number(), z.number()]).optional().catch(undefined),
    }),
  ),
});
export type SettingsView = z.output<typeof SettingsDocument>;

export const readSettings = (document: Record<string, unknown>): SettingsView =>
  SettingsDocument.parse(document);
