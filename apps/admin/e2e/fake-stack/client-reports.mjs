// The monthly reports in the fake stack: a fake of the functions of 20261231480000_client_reports.sql over three of
// clients.mjs's fixtures, and the configurator server's address that sends one. Made-up figures only. This is not the
// database: SQL test 0088 checks that. `access(claims, area, action)`, `canExecute(claims, function)`, `roleOf(claims)`.
import { createHash, randomUUID } from "node:crypto";
import { CLIENT_IDS } from "./clients.mjs";

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const ok = (body) => ({ status: 200, body });
const mark = (figures) => createHash("md5").update(JSON.stringify(figures)).digest("hex");
/** The key the sent email's link has here. */
export const REPORT_KEY = "ab".repeat(32);

const daysOf = (month) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
/** Whole numbers for each day that add up to the total. */
const spread = (total, days) =>
  Array.from({ length: days }, (_, i) => Math.floor(total / days) + (i < total % days ? 1 : 0));
const car = (model, market, used, before, seconds, drives, colour) => ({
  brand: "fxa",
  model,
  name: `Fixture ${model.toUpperCase()}`,
  name_ar: null,
  market,
  used,
  used_before: before,
  seconds,
  test_drives: drives,
  colour,
});

const FIGURES = {
  [CLIENT_IDS.yearly]: (month) => ({
    format: 1,
    cars: {
      used: 1284,
      used_before: 1088,
      seen: 3905,
      seconds: 126.2,
      seconds_before: 118,
      test_drives: 26,
      test_drives_before: 19,
      list: [
        car("alpha-01", "eg", 612, 498, 134, 14, "desert-sand"),
        car("beta-9", "ae", 561, 578, 121, 12, "night-black"),
        car("gamma", "eg", 111, 12, 112, 0, null),
        car("delta", "eg", 0, 0, null, 0, null),
      ],
      days: spread(1284, daysOf(month)),
      days_before: spread(1088, 30),
      countries: { EG: 1058, AE: 151, other: 52, unknown: 23 },
      cities: { "Cairo, EG": 604, "Giza, EG": 171, "Dubai, AE": 97, other: 412 },
      sites: { "www.fixture-motors.test": 861, "dealer.fixture.test": 380, unknown: 43 },
      devices: { phone: 668, desktop: 583, tablet: 33 },
      colours: { "desert-sand": 318, "night-black": 274, other: 4 },
      trims: { premium: 241, comfort: 188 },
    },
    ngen: {
      pictures: 84,
      pictures_before: 61,
      tokens: 1920,
      people: 4,
      cars: { "Fixture ALPHA-01": 47, "Fixture BETA-9": 25, unknown: 12 },
      days: spread(84, daysOf(month)),
      left: 3410,
      used: 1590,
      period_to: "2027-02-13",
    },
  }),
  [CLIENT_IDS.openTrial]: (month) => ({
    format: 1,
    cars: null,
    ngen: {
      pictures: 212,
      pictures_before: 148,
      tokens: 4310,
      people: 6,
      cars: { "Fixture ALPHA-01": 131, "Fixture BETA-9": 81 },
      days: spread(212, daysOf(month)),
      left: 690,
      used: 4310,
      period_to: null,
    },
  }),
  [CLIENT_IDS.late]: () => ({
    format: 1,
    cars: {
      used: 37,
      used_before: 52,
      seen: 1410,
      seconds: 100,
      seconds_before: 104,
      test_drives: 0,
      test_drives_before: 1,
      list: [car("alpha-01", "eg", 21, 29, 108, 0, null), car("beta-9", "eg", 16, 23, 92, 0, null)],
    },
    ngen: null,
  }),
};
const ADDRESSES = {
  [CLIENT_IDS.yearly]: ["marketing@fixture-motors.test", "billing@fixture-motors.test"],
  [CLIENT_IDS.late]: ["hello@late-cars.test"],
};

export function clientReportsFake({ state, raw, access, canExecute, roleOf, secret }) {
  // Changing and sending are the owner's and operations' alone, whoever else changes clients.
  const maySend = (claims) =>
    access(claims, "clients", "w") && ["superadmin", "ops"].includes(roleOf(claims));
  let reports;
  let sends;
  let server;
  let clock;
  const reset = () => ([reports, sends, server, clock] = [new Map(), [], "sent", 0]);
  reset();
  const tick = () => new Date(Date.now() + (clock += 1)).toISOString();
  const cairoMonth = () =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" }).format(new Date()).slice(0, 7);
  const at = (id, month) => reports.get(`${id} ${month}`);
  const put = (id, month, fields) => {
    const now = {
      state: "draft",
      note: null,
      sent_at: null,
      sent_by: null,
      ...at(id, month),
      ...fields,
      updated_at: tick(),
    };
    reports.set(`${id} ${month}`, now);
    return now;
  };
  const last = (id, month) => sends.filter((s) => s.org === id && s.month === month).at(-1) ?? null;
  const figuresOf = (id, month) =>
    at(id, month)?.figures ?? FIGURES[id]?.(month) ?? { format: 1, cars: null, ngen: null };
  const FIRST = "somebody else changed this first: look at it again";

  const rpcs = {
    admin_client_reports: (_claims, { p_month: month }) =>
      ok(
        Object.keys(FIGURES)
          .map((id) => ({
            org_id: id,
            name: raw(id).name,
            plan_name: "Growth",
            state: at(id, month)?.state ?? "draft",
            has_note: Boolean(at(id, month)?.note),
            has_address: Boolean(ADDRESSES[id]),
            sent_at: at(id, month)?.sent_at ?? null,
            send_state: last(id, month)?.state ?? null,
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      ),
    admin_client_report: (claims, { p_org_id: id, p_month: month }) => {
      const [r, send, figures] = [at(id, month), last(id, month), figuresOf(id, month)];
      return ok({
        client: { id, name: raw(id).name, name_ar: null },
        month,
        ready: month.slice(0, 7) < cairoMonth(),
        gets_report: Boolean(FIGURES[id]),
        may_change: maySend(claims),
        lang: "en",
        note: r?.note ?? null,
        state: r?.state ?? "draft",
        sent_at: r?.sent_at ?? null,
        sent_by: r?.sent_by ?? null,
        updated_at: r?.updated_at ?? null,
        addresses: ADDRESSES[id] ?? [],
        send: send && {
          id: send.id,
          state: send.state,
          sent_to: send.to,
          asked_at: send.asked_at,
          asked_by: "Fixture Ops",
          finished_at: null,
          link_ends_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        },
        figures,
        figures_mark: mark(figures),
      });
    },
    admin_save_client_report: (_claims, a) => {
      const was = at(a.p_org_id, a.p_month);
      if ((was?.updated_at ?? null) !== a.p_expected_updated_at) return raise(409, "PT409", FIRST);
      if (was?.state === "sent")
        return raise(409, "PT409", "this report was sent, so it stays as it is");
      return ok({
        updated_at: put(a.p_org_id, a.p_month, { note: a.p_note }).updated_at,
        changed: true,
      });
    },
    admin_send_client_report: (_claims, a) => {
      const [id, month] = [a.p_org_id, a.p_month];
      const was = at(id, month);
      if ((was?.updated_at ?? null) !== a.p_expected_updated_at) return raise(409, "PT409", FIRST);
      if (!ADDRESSES[id]?.includes(a.p_send_to))
        return raise(409, "PT409", "that isn't an address we have for this client");
      const figures = figuresOf(id, month);
      if (a.p_figures_mark !== mark(figures))
        return raise(409, "PT409", "the figures aren't the ones shown any more: look at it again");
      const now = put(id, month, {
        state: "sent",
        figures,
        sent_at: was?.sent_at ?? tick(),
        sent_by: "Fixture Ops",
      });
      const send = {
        id: randomUUID(),
        org: id,
        month,
        to: a.p_send_to,
        subject: a.p_subject,
        lines: a.p_lines,
        state: "asked",
        asked_at: new Date().toISOString(),
      };
      sends.push(send);
      return ok({ send_id: send.id, updated_at: now.updated_at });
    },
    admin_settle_report_send: (_claims, a) => {
      const send = sends.find((s) => s.id === a.p_send_id);
      if (!send) return raise(404, "PT404", "no such sending");
      finish(send, a.p_arrived ? "sent" : "failed");
      return ok({ state: at(send.org, send.month).state });
    },
  };
  function finish(send, outcome) {
    send.state = outcome;
    const again = sends.some(
      (s) => s !== send && s.org === send.org && s.month === send.month && s.state === "sent",
    );
    if (outcome === "failed" && !again)
      put(send.org, send.month, { state: "draft", figures: null, sent_at: null, sent_by: null });
  }

  return {
    reset,
    setServer: (outcome) => (server = outcome),
    /** What was emailed: never on a page, for the tests. */
    emails: () =>
      sends.map(({ to, subject, lines, state: went }) => ({ to, subject, lines, went })),
    /** Somebody else's note, behind the page's back. */
    touch: (id, month) => put(id, month, { note: "Somebody else wrote this." }),
    handles: (name) => Object.hasOwn(rpcs, name),
    rpc(name, claims, args) {
      if (state.reports === "missing") return raise(404, "PGRST202", "no such function");
      const may = /^admin_client_reports?$/.test(name)
        ? access(claims, "clients", "r")
        : maySend(claims);
      if (!canExecute(claims, `public.${name}`) || !may) return raise(403, "42501", "not allowed");
      if (state.reports === "down") return raise(500, "XX000", "down");
      return rpcs[name](claims, args);
    },
    /** public.client_report_by_link: the visitor's role alone may ask. */
    byLink(claims, { p_key: key }) {
      if (claims || !canExecute(claims, "public.client_report_by_link"))
        return raise(403, "42501", "not allowed");
      if (state.reports === "down") return raise(500, "XX000", "down");
      const send = sends.find((s) => s.state === "sent");
      const r = send && at(send.org, send.month);
      if (!r || key !== REPORT_KEY) return ok(null);
      return ok({
        client: { name: raw(send.org).name, name_ar: null },
        month: send.month,
        lang: "en",
        note: r.note,
        figures: r.figures,
        sent_at: r.sent_at,
        link_ends_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      });
    },
    /** POST /api/internal/report-send; null: the connection drops. */
    server(authorization, { send_id: id }) {
      if (authorization !== `Bearer ${secret}`)
        return { status: 401, body: { error: "unauthorised" } };
      if (server === "none") return { status: 404, body: { error: "not_found" } };
      if (server === "no_email") return { status: 503, body: { error: "no_email" } };
      const send = sends.find((s) => s.id === id && s.state === "asked");
      if (!send) return { status: 409, body: { error: "not_claimed" } };
      if (server === "drop") {
        send.state = "taken";
        return null;
      }
      finish(send, server);
      return { status: 200, body: { ok: true, outcome: server, code: null, recorded: true } };
    },
  };
}
