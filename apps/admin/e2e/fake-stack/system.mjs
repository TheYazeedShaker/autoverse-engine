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
export function answerSystem(mode, name, args, may) {
  if (mode === "missing") return refusal(404, "PGRST202");
  if (!may) return refusal(403, "42501");
  if (mode === "down") return refusal(500, "XX000");
  if (mode === "empty") return { status: 200, body: EMPTY[name] };
  if (mode === "many" && name === "admin_ops_uptime_daily") return { status: 200, body: MANY };
  const hidden = Object.keys(HIDDEN).flatMap((k) => (may[k] ? [] : HIDDEN[k]));
  const body = JSON.stringify(ANSWERS[name](args, may), (key, value) =>
    hidden.includes(key) ? null : value,
  );
  return { status: 200, body: JSON.parse(body) };
}
