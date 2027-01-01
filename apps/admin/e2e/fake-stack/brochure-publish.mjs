// One brochure's page in the fake stack: a fake of the functions of 20261231500000_brochure_publish.sql over the
// fixtures of brochures.mjs, and the configurator server's three addresses for a brochure (its docs/new-admin.md).
// Made-up cars only. This is not the database, nor that server: SQL test 0090 and the server's own tests check those.
import { createHash, randomUUID } from "node:crypto";

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const ok = (body) => ({ status: 200, body });
const keyOf = (brand, market, model) => `${brand}.${market}.${model}`;
const BEFORE = "2026-12-20T09:00:00+00:00";

/** Filled in and whole; the second of the two can't go out yet. */
const DRAFTS = {
  "kestrane.QX.car-1": { name: "K 9", page_brand: "kestrane-qx", problems: [] },
  "lumora.QX.alpha-01": { name: "Vela 3", page_brand: "fxa-qx", problems: [] },
  "lumora.QY.car-2": {
    name: "Vela 3",
    page_brand: "lumora-qy",
    problems: ["Add a photo to “Gallery”.", "Pick a design."],
  },
};

export function brochurePublishFake({ state, access, canExecute, roleOf, secret, site }) {
  const mayPublish = (claims) =>
    access(claims, "brochures", "w") && ["superadmin", "ops"].includes(roleOf(claims));
  let pages;
  let history;
  let requests;
  let clock;
  let price;
  let server;
  const tick = () => new Date(Date.now() + (clock += 1)).toISOString();
  const reset = () => {
    [requests, clock, price, server] = [new Map(), 0, 1_250_000, "published"];
    pages = new Map([
      [
        "lumora.QX.alpha-01",
        {
          state: "published",
          published_at: BEFORE,
          taken_down_at: null,
          page_brand: "fxa-qx",
          updated_at: BEFORE,
        },
      ],
      [
        "kestrane.QY.car-1",
        {
          state: "earlier_page",
          published_at: BEFORE,
          taken_down_at: BEFORE,
          page_brand: "kestrane-qy",
          updated_at: BEFORE,
        },
      ],
    ]);
    history = new Map([
      [
        "lumora.QX.alpha-01",
        [{ action: "publish", at: BEFORE, by: "Fixture Before", version: 1, from_at: null }],
      ],
    ]);
  };
  reset();

  const agreed = new Map();
  const onPage = () => ({
    coming_soon: false,
    says: ["On sale in QX"],
    button: "Book a test drive",
    currency: "QXD",
    prices: [
      { trim: "Base Line", amount: price },
      { trim: "Top Line", amount: null },
    ],
  });
  const printOf = (key) =>
    createHash("md5")
      .update(key + JSON.stringify(onPage()))
      .digest("hex");
  const linesOf = (key) => history.get(key) ?? [];
  const write = (key, line, page) => {
    const at = tick();
    history.set(key, [
      { at, by: "Fixture Ops", version: null, from_at: null, ...line },
      ...linesOf(key),
    ]);
    const was = pages.get(key);
    pages.set(key, {
      state: "none",
      published_at: null,
      taken_down_at: null,
      page_brand: DRAFTS[key]?.page_brand ?? null,
      ...was,
      ...page(at),
      updated_at: at,
    });
    return at;
  };
  const open = (key) => [...requests.values()].find((r) => r.key === key && r.open) ?? null;
  const FIRST = "somebody else changed this first: look at it again";

  const rpcs = {
    admin_brochures_offline: () =>
      ok(
        [...pages]
          .filter(([, p]) => p.state === "offline")
          .map(([key, p]) => {
            const [brand_key, market_code, page_model] = key.split(".");
            return { brand_key, market_code, page_brand: p.page_brand, page_model };
          }),
      ),
    admin_brochure: (claims, { p_brand_id: brand, p_market: market, p_model_id: model }) => {
      const key = keyOf(brand, market, model);
      const page = pages.get(key);
      const live = page?.state === "published";
      const current = live ? linesOf(key).find((l) => l.version !== null)?.version : undefined;
      const waiting = open(key);
      const said = agreed.get(`${brand}.${market}`);
      return ok({
        page: {
          state: "none",
          published_at: null,
          taken_down_at: null,
          page_brand: null,
          updated_at: null,
          design: null,
          ...page,
        },
        can_publish: mayPublish(claims),
        needs_agreement: !said,
        agreement: mayPublish(claims) ? (said ?? null) : null,
        under_way: waiting && {
          id: waiting.id,
          action: waiting.action,
          asked_at: waiting.asked_at,
          by: "Fixture Ops",
        },
        history: linesOf(key).map((l) => ({
          ...l,
          current: l.version !== null && l.version === current,
        })),
      });
    },
    admin_request_brochure_publish: (_claims, a) => {
      const key = keyOf(a.p_brand_id, a.p_market, a.p_model_id);
      if ((pages.get(key)?.updated_at ?? null) !== a.p_expected_updated_at)
        return raise(409, "PT409", FIRST);
      if (open(key))
        return raise(
          409,
          "PT409",
          "this brochure is being published right now: look again in a minute",
        );
      if (!agreed.has(`${a.p_brand_id}.${a.p_market}`) && !a.p_agreed_by)
        return raise(400, "22023", "say who agreed at the client");
      const id = randomUUID();
      requests.set(id, {
        id,
        key,
        action: a.p_action,
        fingerprint: a.p_fingerprint,
        version: a.p_version,
        agreement: a.p_agreed_by && {
          agreed_by: a.p_agreed_by,
          agreed_on: a.p_agreed_on,
          kept_at: a.p_agreement_kept_at,
        },
        asked_at: tick(),
        open: true,
      });
      return ok({ request_id: id });
    },
    admin_take_down_brochure: (_claims, a) => {
      const key = keyOf(a.p_brand_id, a.p_market, a.p_model_id);
      if ((pages.get(key)?.updated_at ?? null) !== a.p_expected_updated_at)
        return raise(409, "PT409", FIRST);
      const waiting = open(key);
      if (waiting) waiting.open = false;
      const next = a.p_offline ? "offline" : "earlier_page";
      const at = write(key, { action: next }, (now) => ({
        state: next,
        taken_down_at: now,
        page_brand: pages.get(key)?.page_brand ?? a.p_page_brand,
      }));
      // One that only ever was offline is again what it was before.
      if (next === "earlier_page" && !pages.get(key).published_at) {
        pages.delete(key);
        return ok({ state: next, updated_at: null });
      }
      return ok({ state: next, updated_at: at });
    },
  };

  const PATHS = {
    "/api/internal/brochure": ({ brand, market, model }) => {
      const key = keyOf(brand, market, model);
      const draft = DRAFTS[key];
      if (!draft) return { status: 404, body: { error: "no_brochure" } };
      const whole = draft.problems.length === 0;
      return ok({
        ok: true,
        ...draft,
        brand_name: "Fixture",
        design: "one",
        address: `/brands/${draft.page_brand}/${model}`,
        changed_at: "2026-12-28T09:00:00.000Z",
        notes: [],
        on_page: onPage(),
        fingerprint: whole ? printOf(key) : null,
        can_preview: true,
        can_publish: server !== "not_moved",
      });
    },
    "/api/internal/brochure/preview": ({ brand, market, model }) => {
      const draft = DRAFTS[keyOf(brand, market, model)];
      if (!draft || server === "no_draft") return { status: 503, body: { error: "no_preview" } };
      return ok({ ok: true, url: `${site()}/brands/${draft.page_brand}/${model}?preview=fixture` });
    },
    "/api/internal/brochure/publish": ({ request_id: id }) => {
      const asked = requests.get(id);
      if (!asked?.open) return { status: 409, body: { error: "not_claimed" } };
      // Taken, and never heard of again: the request stays under way.
      if (server === "drop") return null;
      asked.open = false;
      const said = (outcome, code = null, reasons = []) =>
        ok({
          ok: true,
          outcome,
          code,
          reasons,
          ...(outcome === "published" ? { shows: "now" } : {}),
        });
      if (server === "not_whole") return said("refused", "not_whole", ["Its design was retired."]);
      if (asked.action === "publish" && asked.fingerprint !== printOf(asked.key))
        return said("refused", "changed");
      const from = linesOf(asked.key).find((l) => l.version === asked.version);
      if (asked.agreement) agreed.set(asked.key.split(".").slice(0, 2).join("."), asked.agreement);
      const version = Math.max(0, ...linesOf(asked.key).map((l) => l.version ?? 0)) + 1;
      write(
        asked.key,
        { action: asked.action, version, from_at: asked.version === null ? null : from?.at },
        (now) => ({ state: "published", published_at: now, taken_down_at: null }),
      );
      return said("published");
    },
  };

  return {
    reset() {
      reset();
      agreed.clear();
    },
    /** How the configurator server behaves: published, not_moved, off, no_answer, no_draft, not_whole or drop. */
    setServer: (next) => (server = next),
    /** A price somebody changed behind the page's back. */
    touch: () => (price += 1),
    handles: (name) => Object.hasOwn(rpcs, name),
    rpc(name, claims, args) {
      if (state.brochurePages === "missing") return raise(404, "PGRST202", "no such function");
      const may = /^admin_brochures?(_offline)?$/.test(name)
        ? access(claims, "brochures", "r")
        : mayPublish(claims);
      if (!canExecute(claims, `public.${name}`) || !may) return raise(403, "42501", "not allowed");
      if (state.brochurePages === "down") return raise(500, "XX000", "down");
      return rpcs[name](claims, args);
    },
    /** The list's rows (brochures.mjs) after what was done here. */
    rows: (rows) =>
      rows.map((row) => {
        const page = pages.get(keyOf(row.brand_key, row.market_code, row.page_model));
        if (!page || page.updated_at === BEFORE) return row;
        const up = page.state === "published";
        return {
          ...row,
          state: up ? "published" : "taken_down",
          published_at: page.published_at ?? page.taken_down_at,
          page_brand: page.page_brand,
          changed_since: false,
        };
      }),
    isServerCall: (path) => Object.hasOwn(PATHS, path),
    /** null: the connection drops. */
    server(path, authorization, body) {
      if (authorization !== `Bearer ${secret}`)
        return { status: 401, body: { error: "unauthorised" } };
      if (server === "off") return { status: 404, body: { error: "not_found" } };
      if (server === "no_answer") return null;
      return PATHS[path](body);
    },
  };
}
