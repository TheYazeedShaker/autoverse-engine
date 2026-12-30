// Changing a car's Setup and Interactions (A12), as the page's three other sides answer it: the configurator
// server's read and save of its live file (its docs/new-admin.md), and the versions kept in the database
// (supabase/migrations/20261231360000_car_settings_versions.sql), written through admin-mutate's own handler.
// Made-up cars. This is not the database, nor the server: SQL test 0076 and the server's own tests check those.
import { createHash } from "node:crypto";
import { LINKS, settingsDocumentOf } from "./catalogue.mjs";
import { LIVE_SECRET } from "./live-facts.mjs";

const READ = "/api/internal/car-settings";
const SAVE = "/api/internal/car-settings/save";
const NAMES = [
  "ui",
  "defaults",
  "lightings",
  "defaults_lighting",
  "dayNight",
  "interactionBase",
  "interactions",
];
const RPCS = [
  "admin_save_car_settings",
  "admin_mark_car_settings_live",
  "admin_car_settings_versions",
];
const CHOICES = {
  trims: [
    { id: "base_line", label: "Base Line", colours: ["Pearl_White"], interiors: ["Black_&_Tan"] },
    { id: "top_line", label: "Top Line", colours: ["Pearl_White", "Dune"], interiors: [] },
  ],
  colours: [
    { id: "Pearl_White", label: "Pearl White" },
    { id: "Dune", label: "Dune" },
  ],
  interiors: [
    { id: "Black_&_Tan", label: "Black & Tan" },
    { id: "Grey", label: "Grey" },
  ],
  fonts: ["Fixture Sans", "Fixture Serif"],
  icons: ["modelName"],
};
/** One more interaction in the live file than in the copy, without a film of its own. */
const LIGHTS = {
  id: "head-lights",
  label: "Head lights",
  totalFrames: 101,
  framesPerSecond: 30,
  visibleRange: [18, 26],
  folder: "Config-H-Lights",
  startFrame: 22,
  positions: [
    { frame: 18, x: 61.8, y: 48 },
    { frame: 26, x: 52.4, y: 47.2 },
  ],
  reverse: true,
  returnToBaseOnComplete: false,
};
const print = (sections) => createHash("sha256").update(JSON.stringify(sections)).digest("hex");
const raise = (status, code, message) => ({ status, body: { code, message, details: null } });

export function carSettingsFake({ state, access, canExecute, nameOf }) {
  let files, versions;
  function reset() {
    files = new Map(
      LINKS.flatMap((l) => {
        const document = settingsDocumentOf(l);
        if (!document) return [];
        const sections = Object.fromEntries(NAMES.map((n) => [n, document[n] ?? null]));
        sections.interactions = [...(sections.interactions ?? []), LIGHTS];
        sections.lightings = [
          { id: "Outdoor", label: "Outdoor", icon: "sun" },
          { id: "Indoor", label: "Indoor", icon: "lamp" },
        ];
        sections.defaults_lighting = "Outdoor";
        return [[`${l.brand_key}/${l.model_key}`, sections]];
      }),
    );
    versions = new Map();
  }
  reset();

  /** The configurator server's two addresses. `mode`: on, off, down, today, plan, not_saved, lost or kept_lost. */
  function server(path, authorization, asked) {
    if (authorization !== `Bearer ${LIVE_SECRET}`)
      return { status: 401, body: { error: "unauthorised" } };
    const mode = state.carSettings;
    if (mode === "off") return { status: 503, body: { error: "off" } };
    const key = `${asked.brand}/${asked.model}`;
    const file = files.get(key);
    if (!file) return { status: 404, body: { error: "no_car" } };
    if (path === READ) {
      if (mode === "down") return { status: 500, body: { error: "failed" } };
      return {
        status: 200,
        body: {
          brand: asked.brand,
          model: asked.model,
          onNewAdmin: mode !== "today",
          fingerprint: print(file),
          sections: file,
          choices: CHOICES,
          films: mode === "no_films" ? null : ["Config-Doors", "Config-Trunk"],
        },
      };
    }
    if (mode === "today") return { status: 409, body: { error: "not_moved" } };
    if (asked.fingerprint !== print(file)) return { status: 409, body: { error: "changed" } };
    if (mode === "plan")
      return { status: 409, body: { error: "plan", reasons: ["The plan has no price button."] } };
    if (mode === "not_saved") return { status: 502, body: { error: "not_saved" } };
    if (mode === "lost") return null;
    const next = { ...file, ...asked.sections };
    files.set(key, next);
    // It was written, and the answer never arrived.
    if (mode === "kept_lost") return null;
    return {
      status: 200,
      body: { ok: true, changed: Object.keys(asked.sections), fingerprint: print(next) },
    };
  }

  function rpc(name, claims, a) {
    const writes = name !== "admin_car_settings_versions";
    if (!canExecute(claims, `public.${name}`) || !access(claims, writes ? "w" : "r"))
      return raise(403, "42501", "not allowed");
    const key = `${a.p_brand_key}/${a.p_model_key}`;
    if (!files.has(key)) return raise(404, "PT404", "no such configurator");
    const mine = versions.get(key) ?? [];
    const now = () => new Date().toISOString();
    if (name === "admin_car_settings_versions") {
      const whole = a.p_version && mine.find((v) => v.version === a.p_version);
      if (a.p_version && !whole) return raise(404, "PT404", "no such version");
      const listed = mine.map(({ sections: _sections, by, ...v }) => ({
        ...v,
        created_by: access(claims, "r", "staff") ? nameOf(by) : null,
      }));
      return {
        status: 200,
        body: { versions: listed.reverse(), sections: whole ? whole.sections : null },
      };
    }
    if (name === "admin_mark_car_settings_live") {
      if (state.carSettings === "unmarked") return raise(500, "XX000", "down");
      const v = mine.find((x) => x.version === a.p_version);
      if (!v) return raise(404, "PT404", "no such version");
      v.live_at ??= now();
      v.live_fingerprint ??= a.p_fingerprint;
      return { status: 200, body: { version: v.version, live_at: v.live_at } };
    }
    if (mine.length !== a.p_expected_version)
      return raise(409, "PT409", "somebody else saved this first: look at it again");
    const add = (v) =>
      mine.push({
        version: mine.length + 1,
        created_at: now(),
        live_at: null,
        live_fingerprint: null,
        by: claims.sub,
        ...v,
      });
    if (!mine.some((v) => v.live_fingerprint === a.p_based_on))
      add({
        source: "found",
        sections: a.p_live_sections,
        live_at: now(),
        live_fingerprint: a.p_based_on,
      });
    add({ source: "admin", sections: a.p_sections });
    versions.set(key, mine);
    const last = mine.at(-1);
    return {
      status: 200,
      body: { version: last.version, created_at: last.created_at, found_version: null },
    };
  }

  return {
    reset,
    server,
    rpc,
    handles: (name) => RPCS.includes(name),
    isServerCall: (path) => path === READ || path === SAVE,
    /** Somebody else's change of a live file. */
    change: (key, ui) => files.set(key, { ...files.get(key), ui: { ...files.get(key).ui, ...ui } }),
    live: (key) => files.get(key),
  };
}
