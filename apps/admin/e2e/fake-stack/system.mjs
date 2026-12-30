// The System page's four reads (supabase/migrations/20261231190000_system_reads.sql), as the contract fake
// answers them: what a role isn't told is null here too (supabase/tests/0058 proves the real one). The cars
// are catalogue.mjs's, by today's ids. Made-up people and companies only.

const HOUR = 3_600_000;
const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
const cairoDay = (back) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(
    new Date(Date.now() - back * 24 * HOUR),
  );
const DAY_CHECKS = 288;
/** `misses`: how many checks failed, by how many days ago. */
const daily = (brand_id, model_id, days, misses = {}) => ({
  brand_id,
  model_id,
  days: Array.from({ length: days }, (_, i) => days - 1 - i).map((back) => ({
    day: cairoDay(back),
    checks: DAY_CHECKS,
    ok: DAY_CHECKS - (misses[back] ?? 0),
  })),
});

const ORG = "5ce00000-0000-4000-8000-00000000000";
const signIn = (hours, kind, more = {}) => ({
  at: ago(hours),
  kind,
  method: "password",
  email: "driver@client-one.example.test",
  known: true,
  staff: false,
  org_id: `${ORG}1`,
  org: "Fixture Motors",
  country: "AE",
  city: "Dubai",
  device: "Phone",
  flag: null,
  review: null,
  ...more,
});
const stranger = { known: false, org_id: null, org: null, country: null, city: null };

const ANSWERS = {
  admin_ops_open_problems: () => [
    { id: 4, at: ago(30), kind: "pictures", brand_id: "lumora-qy", model_id: "car-2" },
    { id: 3, at: ago(50), kind: "silent", brand_id: "kestrane", model_id: "car-1" },
    { id: 2, at: ago(2), kind: "problems", brand_id: null, model_id: null },
  ],
  admin_ops_put_away_problems: () => [],
  admin_ops_uptime_daily: ({ p_days }) => [
    daily("kestrane", "car-1", p_days),
    daily("lumora", "car-2", p_days, { 3: 4 }),
    daily("lumora-qy", "car-2", 5, { 0: 200, 1: 288 }),
  ],
  admin_ops_alert_settings: (_, may) => ({
    emails: may.emails,
    paused: true,
    until: cairoDay(-3),
    kinds: { unusual: false },
    recipients: [
      { address: "ops@studio.example.test", on: true, kinds: null, left: false },
      {
        address: "on-call@studio.example.test",
        on: true,
        kinds: ["pictures_down", "pictures_up"],
        left: false,
      },
      { address: "gone@studio.example.test", on: false, kinds: null, left: true },
    ],
  }),
  admin_ngen_sign_ins: ({ p_days }, may) => ({
    days: p_days,
    ...may,
    counts: { signed_in: 41, seen: 12, refused: 7, no_access: 1 },
    questions: [
      { ...signIn(3, null, { country: "FR", city: "Paris" }), flag: "country", times: 2 },
      {
        ...signIn(400, null, { ...stranger, email: "nobody@else.example.test" }),
        flag: "many_refused",
        times: 5,
      },
    ].map((q) => ({ ...q, expected: q.org_id ? ["AE", "EG"] : [] })),
    sign_ins: [
      signIn(3, "signed_in", { country: "FR", city: "Paris", flag: "country" }),
      signIn(5, "signed_in"),
      signIn(6, "refused", { ...stranger, email: "nobody@else.example.test" }),
      signIn(30, "signed_in", {
        email: "artist@studio.example.test",
        staff: true,
        org_id: null,
        org: null,
        country: "EG",
        city: "Cairo",
      }),
    ],
    clients: [
      { id: `${ORG}1`, name: "Fixture Motors", countries: ["AE", "EG"] },
      { id: `${ORG}2`, name: "Second Client", countries: [] },
    ],
  }),
};
export const SYSTEM_READS = Object.keys(ANSWERS);

const EMPTY = {
  admin_ops_open_problems: [],
  admin_ops_put_away_problems: [],
  admin_ops_uptime_daily: [],
  admin_ops_alert_settings: { emails: true, paused: false, until: null, kinds: {}, recipients: [] },
  admin_ngen_sign_ins: null,
};

const HIDDEN = { emails: ["address", "email", "city"], names: ["org", "name"] };
const refusal = (status, code) => ({
  status,
  body: { code, message: "refused", details: null, hint: null },
});

/** As many configurators as the live project has: two with failed checks, in the middle of the list. */
const MANY = Array.from({ length: 39 }, (_, i) =>
  daily("fleet", `unit-${i + 1}`, 14, i === 20 ? { 2: 9 } : i === 30 ? { 5: 90 } : {}),
);

/** `may`: { emails, names }, whether the role reads staff and clients; null when it can't read System. */
export function answerSystem(mode, name, args, may, changed = (_name, body) => body) {
  if (mode === "missing") return refusal(404, "PGRST202");
  if (!may) return refusal(403, "42501");
  if (mode === "down") return refusal(500, "XX000");
  if (mode === "empty") return { status: 200, body: EMPTY[name] };
  if (mode === "many" && name === "admin_ops_uptime_daily") return { status: 200, body: MANY };
  const hidden = Object.keys(HIDDEN).flatMap((k) => (may[k] ? [] : HIDDEN[k]));
  const body = JSON.stringify(changed(name, ANSWERS[name](args, may)), (key, value) =>
    hidden.includes(key) ? null : value,
  );
  return { status: 200, body: JSON.parse(body) };
}

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const CHANGED = () => raise(409, "PT409", "somebody else changed this first: look at it again");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What the page changes (20261231250000 to 20261231270000), reached through admin-mutate's own handler: kept
 * on top of the answers above until the next reset. This is not the database: tests 0065 to 0067 check that.
 * `access(claims, area, action)`, `canExecute(claims, function)`.
 */
export function systemWritesFake({ state, access, canExecute }) {
  let kept;
  function reset() {
    const { recipients, kinds, paused, until } = ANSWERS.admin_ops_alert_settings({}, {});
    kept = {
      emails: { recipients, kinds, paused, until },
      solved: new Set(),
      away: new Set(),
      fine: new Set(),
      countries: new Map(),
    };
  }
  reset();
  const open = () => ANSWERS.admin_ops_open_problems().filter((p) => !kept.solved.has(p.id));
  const ids = (a) => a.p_ids.filter((id) => open().some((p) => p.id === id));
  const seen = (r) => ({ on: r.on, kinds: r.kinds });

  const rpcs = {
    admin_save_alert_recipient: [
      "system",
      (a) => {
        const was = kept.emails.recipients.find((r) => r.address === a.p_address);
        if (!same(was ? seen(was) : null, a.p_expected)) return CHANGED();
        const row = {
          address: a.p_address,
          on: a.p_on,
          kinds: a.p_kinds,
          left: !a.p_on && was?.left,
        };
        kept.emails.recipients = was
          ? kept.emails.recipients.map((r) => (r === was ? row : r))
          : [...kept.emails.recipients, row];
        return { status: 200, body: { on: a.p_on, kinds: a.p_kinds, changed: true } };
      },
    ],
    admin_remove_alert_recipient: [
      "system",
      (a) => {
        const was = kept.emails.recipients.find((r) => r.address === a.p_address);
        if (!was) return raise(404, "PT404", "this address is not on the list");
        if (!same(seen(was), a.p_expected)) return CHANGED();
        kept.emails.recipients = kept.emails.recipients.filter((r) => r !== was);
        return { status: 200, body: { removed: true } };
      },
    ],
    admin_set_alert_kind: [
      "system",
      (a) => {
        if ((kept.emails.kinds[a.p_kind] !== false) !== a.p_expected_on) return CHANGED();
        kept.emails.kinds = { ...kept.emails.kinds, [a.p_kind]: a.p_on };
        return { status: 200, body: { kind: a.p_kind, on: a.p_on, changed: true } };
      },
    ],
    admin_pause_alert_emails: [
      "system",
      (a) => {
        const { paused, until } = kept.emails;
        if (!same([paused, until], [a.p_expected_paused, a.p_expected_until])) return CHANGED();
        Object.assign(kept.emails, { paused: a.p_paused, until: a.p_until });
        return { status: 200, body: { paused: a.p_paused, until: a.p_until, changed: true } };
      },
    ],
    admin_solve_problem: [
      "overview",
      (a) => {
        if (!open().some((p) => p.id === a.p_id)) return raise(404, "PT404", "no such problem");
        kept.solved.add(a.p_id);
        return { status: 200, body: { id: a.p_id, changed: true } };
      },
    ],
    admin_put_away_problems: [
      "overview",
      (a) => {
        for (const id of ids(a)) kept.away.add(id);
        return { status: 200, body: { put_away: a.p_ids.length } };
      },
    ],
    admin_bring_back_problems: [
      "overview",
      (a) => {
        for (const id of ids(a)) kept.away.delete(id);
        return { status: 200, body: { brought_back: a.p_ids.length } };
      },
    ],
    admin_mark_ngen_sign_in_fine: [
      "system",
      (a) => {
        kept.fine.add(`${a.p_flag} ${a.p_country}`);
        return { status: 200, body: { answered: 1 } };
      },
    ],
    admin_sign_out_ngen_person: [
      "system",
      (a) => {
        const { questions } = ANSWERS.admin_ngen_sign_ins({}, {});
        const q = questions.find((x) => x.flag === "country" && x.country === a.p_country);
        if (!q) return raise(404, "PT404", "no such sign-in");
        kept.fine.add(`country ${a.p_country}`);
        return { status: 200, body: { answered: q.times, sessions: 2 } };
      },
    ],
    admin_set_ngen_countries: [
      "system",
      (a) => {
        const org = ANSWERS.admin_ngen_sign_ins({}, {}).clients.find((o) => o.id === a.p_org_id);
        if (!org) return raise(404, "PT404", "no such client");
        if (!same(kept.countries.get(org.id) ?? org.countries, a.p_expected)) return CHANGED();
        kept.countries.set(org.id, a.p_countries);
        return { status: 200, body: { countries: a.p_countries, changed: true } };
      },
    ],
  };

  return {
    reset,
    handles: (name) => Object.hasOwn(rpcs, name),
    /** Somebody else's change, behind the page's back. */
    touch: () => void Object.assign(kept.emails, { paused: true, until: null }),
    /** The reads, as they are after the changes. */
    changed(name, body) {
      switch (name) {
        case "admin_ops_open_problems":
          return open().filter((p) => !kept.away.has(p.id));
        case "admin_ops_put_away_problems":
          return open().filter((p) => kept.away.has(p.id));
        case "admin_ops_alert_settings":
          return { ...body, ...kept.emails };
        case "admin_ngen_sign_ins":
          return {
            ...body,
            questions: body.questions.filter((q) => !kept.fine.has(`${q.flag} ${q.country}`)),
            clients: body.clients.map((o) => ({
              ...o,
              countries: kept.countries.get(o.id) ?? o.countries,
            })),
          };
        default:
          return body;
      }
    },
    rpc(name, claims, args) {
      if (state.system === "missing") return raise(404, "PGRST202", "no such function");
      const [area, write] = rpcs[name];
      const addresses = /recipient/.test(name);
      if (
        !canExecute(claims, `public.${name}`) ||
        !access(claims, area, "w") ||
        (addresses && !access(claims, "staff", "r"))
      )
        return raise(403, "42501", "not allowed");
      return write(args);
    },
  };
}
