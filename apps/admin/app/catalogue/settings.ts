import { z } from "zod";

// What the Setup and Interactions tabs show of the configurator's own document. The document is the configurator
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

const flag = z.boolean().optional().catch(undefined);
const words = z.union([z.string(), z.number()]).optional().catch(undefined);
const pair = z.tuple([z.number(), z.number()]).optional().catch(undefined);
/** Older documents hold only the font's name. */
const font = z
  .union([
    z.string().transform((family) => ({ family, weight: undefined, tracking: undefined })),
    z.object({ family: words, weight: words, tracking: words }),
  ])
  .optional()
  .catch(undefined);
const film = z.object({ totalFrames: count, framesPerSecond: count }).optional().catch(undefined);
const point = z.object({ frame: count, x: count, y: count });

const Ui = z.object({
  showBrandName: flag,
  showModelName: flag,
  showTrim: flag,
  showSlogan: flag,
  showPrice: flag,
  showBuildPrice: flag,
  showTestDrive: flag,
  showShare: flag,
  showPoweredBy: flag,
  reverseDrag: flag,
  dragSensitivity: count,
  brandNameSize: count,
  modelNameSize: count,
  trimSize: count,
  sloganSize: count,
  fonts: z.object({ brandName: font, modelName: font, trim: font, ui: font }).catch({}),
  iconMode: z.object({ brandName: flag, modelName: flag, trim: flag }).catch({}),
});

const SettingsDocument = z.object({
  lightings: list(z.object({ label: z.string() })),
  dayNight: z.object({ day: film, night: film }).catch({}),
  defaults: z
    .object({ gradeId: word, colorId: word, interiorId: word, frameIndex: count })
    .catch({}),
  ui: Ui.catch(Ui.parse({})),
  interactionBase: z.object({ exteriorColorId: word, gradeId: word }).catch({}),
  interactions: list(
    z.object({
      id: z.string(),
      label: z.string(),
      folder: word,
      startFrame: count,
      totalFrames: count,
      framesPerSecond: count,
      visibleRange: pair,
      positions: list(point),
      reverse: flag,
      returnToBaseOnComplete: flag,
    }),
  ),
});
export type SettingsView = z.output<typeof SettingsDocument>;
export type Interaction = SettingsView["interactions"][number];

export const readSettings = (document: Record<string, unknown>): SettingsView =>
  SettingsDocument.parse(document);

export const SWITCHES = [
  "showBrandName",
  "showModelName",
  "showTrim",
  "showSlogan",
  "showPrice",
  "showBuildPrice",
  "showTestDrive",
  "showShare",
  "showPoweredBy",
] as const;

/** As the configurator reads a switch nobody set: on, except the share button. */
export const isShown = (
  ui: Partial<Pick<SettingsView["ui"], (typeof SWITCHES)[number]>>,
  key: (typeof SWITCHES)[number],
) => (key === "showShare" ? ui[key] === true : ui[key] !== false);

/** Pixels of dragging for each picture, when nobody set it. */
export const USUAL_DRAG = 8;

/** One side's settings as words, for telling two sides apart. */
type Told = Record<string, string>;

/** What two markets' settings say differently: each with its name and both values. */
export function differences(a: Told, b: Told): { what: string; a: string; b: string }[] {
  // What only one of them has at all (an interaction, with its parts) is told by the list of names.
  return Object.entries(a).flatMap(([what, x]) => {
    const y = b[what];
    return y === undefined || x === y ? [] : [{ what, a: x, b: y }];
  });
}
