// Changing a car's Setup and Interactions: what an edit does to the live settings, what is refused, and what
// may be asked for at all. Made-up cars only.
import { describe, expect, it } from "vitest";
import { SettingsRequest } from "./contract";
import { apply, changed, problems, realEdits, same, type Choices, type Sections } from "./rules";

const LIVE: Sections = {
  ui: {
    showPrice: false,
    modelNameSize: 40,
    iconMode: { modelName: true },
    fonts: { ui: { family: "Fixture Sans", weight: "600" }, trim: "Fixture Serif" },
  },
  defaults: {
    gradeId: "top",
    colorId: "White",
    interiorId: "Tan",
    seat: "FrontSeat",
    frameIndex: 12,
  },
  lightings: [
    { id: "Outdoor", label: "Outdoor" },
    { id: "Indoor", label: "Indoor" },
  ],
  defaults_lighting: "Outdoor",
  dayNight: { day: { folder: "Day", totalFrames: 122, framesPerSecond: 24 } },
  interactionBase: { folder: "Config-360", exteriorColorId: "White" },
  interactions: [
    {
      id: "doors",
      label: "Doors",
      folder: "Config-Doors",
      filePrefix: "Config-Doors_",
      visibleRange: [2, 16],
      positions: [
        { frame: 2, x: 43.8, y: 47.6 },
        { frame: 16, x: 23.3, y: 47.4 },
      ],
      reverse: true,
      returnToBaseOnComplete: false,
      cancelToInsertFrame: false,
    },
    { id: "bare", label: "Bare", folder: "Config-Bare" },
  ],
};
const CHOICES: Choices = {
  trims: [
    { id: "top", label: "Top", colours: ["White", "Dune"], interiors: [] },
    { id: "base", label: "Base", colours: ["White"], interiors: ["Tan"] },
  ],
  colours: [
    { id: "White", label: "White" },
    { id: "Dune", label: "Dune" },
  ],
  interiors: [{ id: "Tan", label: "Tan" }],
  fonts: ["Fixture Sans"],
  icons: ["modelName"],
  films: ["Config-Doors"],
};
const wrong = (edits: Record<string, string | number | boolean | null>) =>
  problems(LIVE, edits, CHOICES);

describe("an edit", () => {
  it("changes its own value and nothing beside it", () => {
    const next = apply(LIVE, {
      "ui.showPrice": true,
      "interactions.doors.positions.0.x": 50,
      defaults_lighting: "Indoor",
    });
    expect(changed(LIVE, next)).toEqual({
      ui: { ...LIVE.ui, showPrice: true },
      defaults_lighting: "Indoor",
      interactions: [
        {
          ...(LIVE.interactions?.[0] as object),
          positions: [
            { frame: 2, x: 50, y: 47.6 },
            { frame: 16, x: 23.3, y: 47.4 },
          ],
        },
        LIVE.interactions?.[1],
      ],
    });
    expect(LIVE.ui?.showPrice).toBe(false);
  });

  it("takes a value away, and the group with its last one, but never a section", () => {
    expect(apply(LIVE, { "ui.iconMode.modelName": false }).ui).not.toHaveProperty("iconMode");
    expect(apply(LIVE, { "ui.fonts.ui.weight": null }).ui?.fonts).toMatchObject({
      ui: { family: "Fixture Sans" },
    });
    const one: Sections = { ...LIVE, ui: { modelNameSize: 40 } };
    expect(apply(one, { "ui.modelNameSize": null }).ui).toEqual({});
  });

  it("keeps an older file's font when only its weight is set", () => {
    expect(apply(LIVE, { "ui.fonts.trim.weight": "700" }).ui?.fonts).toMatchObject({
      trim: { family: "Fixture Serif", weight: "700" },
    });
  });

  it("sets what goes with playing the film backwards", () => {
    expect(apply(LIVE, { "interactions.doors.reverse": false }).interactions?.[0]).toMatchObject({
      reverse: false,
      returnToBaseOnComplete: true,
      cancelToInsertFrame: false,
    });
  });

  it("is none when it says what is there, or is put back", () => {
    expect(
      realEdits(LIVE, {
        "ui.showPrice": false,
        "ui.iconMode.modelName": true,
        "ui.iconMode.trim": false,
        "ui.trimSize": null,
        "defaults.frameIndex": 13,
      }),
    ).toEqual({ "defaults.frameIndex": 13 });
    expect(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
    expect(same({ a: undefined }, { b: undefined })).toBe(false);
  });
});

describe("what is refused", () => {
  it("is a place the form doesn't have, whatever it says", () => {
    for (const place of [
      "ui.extra",
      "ui",
      "ui.fonts",
      "defaults.seat",
      "lightings.Outdoor.label",
      "interactions.doors.filePrefix",
      "interactions.doors.id",
      "interactions.nobody.label",
      "interactions.doors.positions.2.x",
      "interactionBase.folder",
      "dayNight.night.totalFrames",
      "ui.__proto__.x",
      "colors.White",
    ])
      expect(wrong({ [place]: 1 }), place).toHaveProperty([place]);
  });

  it("is a value of the wrong kind or out of range", () => {
    for (const [place, value] of [
      ["ui.showPrice", "yes"],
      ["ui.showPrice", null],
      ["ui.dragSensitivity", 1],
      ["ui.modelNameSize", 10.5],
      ["ui.fonts.ui.weight", "650"],
      ["ui.fonts.ui.tracking", "wide"],
      ["ui.fonts.ui.family", "Nobody's Sans"],
      ["defaults.frameIndex", 0],
      ["defaults.frameIndex", null],
      ["defaults.gradeId", "gone"],
      ["defaults.interiorId", "gone"],
      ["defaults_lighting", "Night"],
      ["interactionBase.exteriorColorId", "gone"],
      ["interactions.doors.label", " "],
      ["interactions.doors.folder", "Config-Nothing"],
      ["interactions.doors.positions.0.x", 100.1],
      ["interactions.doors.positions.0.frame", 1000],
    ] as const)
      expect(wrong({ [place]: value }), `${place} ${String(value)}`).toHaveProperty([place]);
    for (const [place, value] of [
      ["ui.dragSensitivity", null],
      ["ui.fonts.ui.tracking", "-.02em"],
      ["ui.fonts.ui.tracking", "3"],
      ["interactionBase.exteriorColorId", null],
      ["interactions.doors.positions.0.x", 0],
    ] as const)
      expect(wrong({ [place]: value }), `${place} ${String(value)}`).toEqual({});
  });

  it("is a price switched on, which can only go off", () => {
    expect(wrong({ "ui.showPrice": true })).toHaveProperty(["ui.showPrice"]);
    const on: Sections = { ...LIVE, ui: { ...LIVE.ui, showPrice: true } };
    expect(problems(on, { "ui.showPrice": false }, CHOICES)).toEqual({});
    expect(wrong({ "ui.showBuildPrice": true })).toEqual({});
  });

  it("is a colour the trim it opens on doesn't have, also when the trim is what changes", () => {
    expect(wrong({ "defaults.colorId": "Dune" })).toEqual({});
    expect(wrong({ "defaults.gradeId": "base" })).toEqual({});
    expect(Object.keys(wrong({ "defaults.gradeId": "base", "defaults.colorId": "Dune" }))).toEqual([
      "defaults.colorId",
    ]);
  });

  it("is a button that ends before it starts, or has half a place", () => {
    const at = "interactions.doors";
    expect(Object.keys(wrong({ [`${at}.positions.0.frame`]: 16 }))).toEqual([
      `${at}.positions.1.frame`,
    ]);
    expect(Object.keys(wrong({ [`${at}.visibleRange.0`]: 17 }))).toEqual([`${at}.visibleRange.1`]);
    expect(Object.keys(wrong({ "interactions.bare.positions.0.x": 5 })).length).toBe(5);
  });

  it("is never an old fault that isn't being changed", () => {
    const old: Sections = { ...LIVE, defaults: { ...LIVE.defaults, colorId: "gone" } };
    expect(problems(old, { "defaults.frameIndex": 3 }, CHOICES)).toEqual({});
    expect(problems(old, { "interactions.bare.label": "Bonnet" }, CHOICES)).toEqual({});
  });
});

describe("a request", () => {
  const car = { brandKey: "fx", modelKey: "one", fingerprint: "0123456789abcdef", seen: 0 };
  const takes = (request: object) => SettingsRequest.safeParse({ ...car, ...request }).success;

  it("names a car, the file it was looking at, and only values", () => {
    expect(takes({ action: "save", edits: { "ui.showPrice": true } })).toBe(true);
    expect(takes({ action: "put_back", version: 2 })).toBe(true);
    for (const bad of [
      { action: "save", edits: {} },
      { action: "save", edits: { "colors.x": 1 } },
      { action: "save", edits: { "ui.fonts": { ui: {} } } },
      { action: "save", edits: { "ui.showPrice": true }, brandKey: "../x" },
      { action: "save", edits: { "ui.showPrice": true }, fingerprint: "" },
      { action: "save", edits: { "ui.showPrice": true }, sections: {} },
      { action: "put_back", version: 0 },
      { action: "delete", version: 1 },
    ])
      expect(takes(bad), JSON.stringify(bad)).toBe(false);
  });
});
