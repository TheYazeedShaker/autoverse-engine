import { editCopy } from "./copy";

// What can be changed of a car's Setup and Interactions, one value at a time, and what each may be. The form
// checks with these before it sends, and the action again before anything is kept. An edit names its place
// ("ui.showPrice", "interactions.doors.positions.0.x"); a place that isn't here can't be changed, so nothing
// else of the car's settings is ever touched. The configurator server checks what it is given itself.

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type Named = { [key: string]: Json };
/** The edited sections of a car's settings file, whole; null for one it doesn't have. */
export interface Sections {
  ui: Named | null;
  defaults: Named | null;
  lightings: Json[] | null;
  defaults_lighting: string | null;
  dayNight: Named | null;
  interactionBase: Named | null;
  interactions: Json[] | null;
}
export type SectionName = keyof Sections;
export type Value = string | number | boolean | null;
/** null takes the value away: the configurator's own is used again. */
export type Edits = Readonly<Record<string, Value>>;

interface Choice {
  id: string;
  label: string;
}
/** What the settings may name: only what is in the car's live file. */
export interface Choices {
  trims: (Choice & { colours: string[]; interiors: string[] })[];
  colours: Choice[];
  interiors: Choice[];
  fonts: string[];
  /** The names that have a logo to show instead: "brandName", "modelName", "trim". */
  icons: string[];
  /** The interactions' folders that have a film; null when the server doesn't say. */
  films: string[] | null;
}

export const SECTIONS = [
  "ui",
  "defaults",
  "lightings",
  "defaults_lighting",
  "dayNight",
  "interactionBase",
  "interactions",
] as const satisfies readonly SectionName[];

const c = editCopy.errors;
type Rule = (value: Value) => string | null;

const whole =
  (least: number, most: number, optional = false): Rule =>
  (v) =>
    (optional && v === null) ||
    (typeof v === "number" && Number.isInteger(v) && v >= least && v <= most)
      ? null
      : c.whole(least, most);
const flag: Rule = (v) => (typeof v === "boolean" ? null : c.invalid);
/** For the price, which the configurators don't show yet: it can only be switched off. The configurator server
 *  refuses it too. */
const offOnly: Rule = (v) => (v === false ? null : c.priceLocked);
const percent: Rule = (v) => (typeof v === "number" && v >= 0 && v <= 100 ? null : c.percent);
const words =
  (most: number): Rule =>
  (v) =>
    typeof v === "string" && v.trim() !== "" && v.length <= most ? null : c.words(most);
/** An id of the car's own: which ones there are is checked with the whole. */
const id: Rule = (v) =>
  v === null || (typeof v === "string" && v.length <= 200) ? null : c.invalid;
const oneOf =
  (values: readonly string[]): Rule =>
  (v) =>
    v === null || values.includes(String(v)) ? null : c.invalid;
const spacing: Rule = (v) =>
  v === null || (typeof v === "string" && /^-?(\d{1,3}|\d{0,3}\.\d{1,3})(em|rem|px)?$/.test(v))
    ? null
    : c.spacing;

export const WEIGHTS = ["100", "200", "300", "400", "500", "600", "700", "800", "900"] as const;
export const MOST_PICTURE = 999;

const picture = whole(1, MOST_PICTURE);
const RULES: readonly [RegExp, Rule][] = [
  [
    /^ui\.(showBrandName|showModelName|showTrim|showSlogan|showBuildPrice|showTestDrive|showShare|showPoweredBy|reverseDrag)$/,
    flag,
  ],
  [/^ui\.showPrice$/, offOnly],
  [/^ui\.dragSensitivity$/, whole(2, 200, true)],
  [/^ui\.(brandNameSize|modelNameSize|trimSize)$/, whole(10, 300, true)],
  [/^ui\.sloganSize$/, whole(10, 600, true)],
  [/^ui\.fonts\.(brandName|modelName|trim|ui)\.family$/, id],
  [/^ui\.fonts\.(brandName|modelName|trim|ui)\.weight$/, oneOf(WEIGHTS)],
  [/^ui\.fonts\.(brandName|modelName|trim|ui)\.tracking$/, spacing],
  [/^ui\.iconMode\.(brandName|modelName|trim)$/, flag],
  [/^defaults\.frameIndex$/, picture],
  [/^defaults\.(gradeId|colorId|interiorId)$/, id],
  [/^defaults_lighting$/, id],
  [/^dayNight\.(day|night)\.totalFrames$/, picture],
  [/^dayNight\.(day|night)\.framesPerSecond$/, whole(1, 120)],
  [/^interactionBase\.(exteriorColorId|gradeId)$/, id],
  [/^interactions\.[^.]+\.label$/, words(60)],
  [/^interactions\.[^.]+\.folder$/, words(200)],
  [/^interactions\.[^.]+\.(startFrame|totalFrames)$/, picture],
  [/^interactions\.[^.]+\.framesPerSecond$/, whole(1, 120)],
  [/^interactions\.[^.]+\.reverse$/, flag],
  [/^interactions\.[^.]+\.visibleRange\.[01]$/, picture],
  [/^interactions\.[^.]+\.positions\.[01]\.frame$/, picture],
  [/^interactions\.[^.]+\.positions\.[01]\.[xy]$/, percent],
];

type Tree = { [key: string]: unknown };
const isTree = (v: unknown): v is Tree => typeof v === "object" && v !== null && !Array.isArray(v);

/** The same, whatever order the names are in: taking a value away and putting it back is no change. */
export function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isTree(a) && isTree(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
    );
  }
  return Object.is(a, b);
}

/** A copy with one value put at a place, or taken away. */
function put(at: unknown, [key, ...rest]: readonly string[], value: Value, deep = 0): unknown {
  if (key === undefined) return value;
  if (Array.isArray(at)) {
    // A list of things with ids is addressed by id, one without by its place.
    const byId = at.some((x) => isTree(x) && "id" in x);
    const i = byId ? at.findIndex((x) => isTree(x) && x.id === key) : Number(key);
    if (byId && i < 0) return at;
    const next: unknown[] = [...at];
    next[i] = put(at[i], rest, value, deep + 1);
    return next;
  }
  const tree = isTree(at) ? at : {};
  const next = put(tree[key], rest, value, deep + 1);
  // An empty group of fonts or logos is left out, as today's admin does; a section never is.
  if (next === null || (deep > 0 && isTree(next) && Object.keys(next).length === 0))
    return Object.fromEntries(Object.entries(tree).filter(([k]) => k !== key));
  return { ...tree, [key]: next };
}

/** The settings with these edits made. */
export function apply(sections: Sections, edits: Edits): Sections {
  let next: Tree = { ...sections };
  for (const [place, value] of Object.entries(edits)) {
    const path = place.split(".");
    // An older file has only the font's name.
    if (path[1] === "fonts" && path[2] && isTree(next.ui) && isTree(next.ui.fonts)) {
      const family = next.ui.fonts[path[2]];
      if (typeof family === "string")
        next = { ...next, ui: { ...next.ui, fonts: { ...next.ui.fonts, [path[2]]: { family } } } };
    }
    // A logo that is off isn't there at all.
    const off = path[1] === "iconMode" && value === false;
    if (path[0] === "interactions" && path[1] && path[2] && path[2] in EMPTY)
      next = withList(next, path[1], path[2]);
    next = put(next, path, off ? null : value) as Tree;
    if (path[0] === "interactions" && path[2] === "reverse") {
      // The two go together: a film that isn't played backwards returns to the car by itself.
      for (const [key, v] of [
        ["returnToBaseOnComplete", value === false],
        ["cancelToInsertFrame", false],
      ] as const)
        next = put(next, ["interactions", path[1] ?? "", key], v) as Tree;
    }
  }
  return { ...sections, ...(next as Partial<Sections>) };
}

const EMPTY: Record<string, unknown[]> = { visibleRange: [1, 1], positions: [{}, {}] };
/** An interaction without its two numbers or places gets them before one is changed. */
function withList(tree: Tree, idOf: string, list: string): Tree {
  if (!Array.isArray(tree.interactions)) return tree;
  return {
    ...tree,
    interactions: tree.interactions.map((x: unknown) =>
      isTree(x) && x.id === idOf && !Array.isArray(x[list]) ? { ...x, [list]: EMPTY[list] } : x,
    ),
  };
}
/** The sections that differ, whole. */
export const changed = (before: Sections, after: Sections): Partial<Sections> =>
  Object.fromEntries(
    SECTIONS.flatMap((name) => (same(before[name], after[name]) ? [] : [[name, after[name]]])),
  );

/** Edits that say what is there already are none. */
export const realEdits = (sections: Sections, edits: Edits): Edits =>
  Object.fromEntries(
    Object.entries(edits).filter(
      ([place, value]) => !same(apply(sections, { [place]: value }), sections),
    ),
  );

/** What is wrong, by place. Only what is being changed is asked about: an old fault never blocks another change. */
export function problems(before: Sections, edits: Edits, choices: Choices): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [place, value] of Object.entries(edits)) {
    const rule = RULES.find(([pattern]) => pattern.test(place))?.[1];
    const wrong = rule ? rule(value) : c.invalid;
    if (wrong) found[place] = wrong;
  }
  if (Object.keys(found).length > 0) return found;

  const after = apply(before, edits);
  const touched = (start: string) => Object.keys(edits).some((p) => p.startsWith(start));
  const has = (list: readonly Choice[], value: unknown) => list.some((x) => x.id === value);
  const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

  if (touched("defaults.")) {
    const d = after.defaults ?? {};
    const trim = choices.trims.find((t) => t.id === d.gradeId);
    if (touched("defaults.gradeId") && !trim) found["defaults.gradeId"] = c.choose;
    for (const [key, list, offered] of [
      ["colorId", choices.colours, trim?.colours],
      ["interiorId", choices.interiors, trim?.interiors],
    ] as const) {
      if (!touched(`defaults.${key}`) && !touched("defaults.gradeId")) continue;
      const value = text(d[key]);
      if (value === null && !touched(`defaults.${key}`)) continue;
      if (!has(list, value)) found[`defaults.${key}`] = c.choose;
      else if (offered?.length && !offered.includes(String(value)))
        found[`defaults.${key}`] = c.notOnTrim;
    }
  }
  if (touched("defaults_lighting")) {
    const ids = (after.lightings ?? []).map((l) => (isTree(l) ? l.id : null));
    if (!ids.includes(after.defaults_lighting)) found.defaults_lighting = c.choose;
  }
  for (const [key, list] of [
    ["exteriorColorId", choices.colours],
    ["gradeId", choices.trims],
  ] as const) {
    const value = text(after.interactionBase?.[key]);
    if (touched(`interactionBase.${key}`) && value !== null && !has(list, value))
      found[`interactionBase.${key}`] = c.choose;
  }
  for (const [place, value] of Object.entries(edits))
    if (
      /^ui\.fonts\..*\.family$/.test(place) &&
      value !== null &&
      !choices.fonts.includes(String(value))
    )
      found[place] = c.choose;

  for (const x of after.interactions ?? []) {
    if (!isTree(x)) continue;
    const at = `interactions.${String(x.id)}`;
    if (!touched(`${at}.`)) continue;
    if (!(before.interactions ?? []).some((i) => isTree(i) && i.id === x.id)) continue;
    const [from, to] = Array.isArray(x.visibleRange) ? (x.visibleRange as unknown[]) : [];
    if (typeof from === "number" && typeof to === "number" && from > to)
      found[`${at}.visibleRange.1`] = c.before;
    const [a, b] = (Array.isArray(x.positions) ? x.positions : []) as unknown[];
    for (const [n, spot] of [a, b].entries())
      for (const key of ["frame", "x", "y"])
        if (touched(`${at}.positions.`) && (!isTree(spot) || typeof spot[key] !== "number"))
          found[`${at}.positions.${n}.${key}`] = c.missing;
    // The configurator goes from A to B as the picture's number goes up.
    if (isTree(a) && isTree(b) && Number(a.frame) >= Number(b.frame) && touched(`${at}.positions.`))
      found[`${at}.positions.1.frame`] = c.afterA;
    if (touched(`${at}.folder`) && !(choices.films ?? []).includes(String(x.folder)))
      found[`${at}.folder`] = c.choose;
  }
  for (const place of Object.keys(edits)) {
    const [section, which] = place.split(".");
    if (
      section === "interactions" &&
      !(before.interactions ?? []).some((i) => isTree(i) && i.id === which)
    )
      found[place] = c.invalid;
    if (section === "dayNight" && !isTree(before.dayNight?.[which ?? ""])) found[place] = c.invalid;
  }
  return found;
}
