// The fake's older leads (A9): made-up people, and public.admin_legacy_leads as A8's migration
// writes it (the role check first, then the arguments, then rows newest first, masked). The raw
// phones and emails exist only here, on the "database" side, so the tests can prove none of them
// reaches the browser. The phones use a country code no country has (+999).

const DAY_MS = 86_400_000;
const RAW_COUNT = 63;

const pad = (n) => String(n).padStart(2, "0");

/** For the tests that need leads and cars to meet: a third each in QX, in QY, and of no known car. */
const OF_CARS = [
  { brand_id: "fxa", model_id: "alpha-01" },
  { brand_id: "fixture-two", model_id: "beta" },
  { brand_id: "gone-brand", model_id: "gone-car" },
];

/** The stored rows, one a day going back from `now`; two brands, both kinds, all four statuses. */
export function legacyLeads(now = Date.now(), ofCars = false) {
  return Array.from({ length: RAW_COUNT }, (_, i) => ({
    id: RAW_COUNT - i,
    at: new Date(now - i * DAY_MS - 60_000).toISOString(),
    brand_id: i % 3 === 0 ? "fixture-brand-b" : "fixture-brand-a",
    model_id: `fixture-model-${(i % 4) + 1}`,
    ...(ofCars ? OF_CARS[i % 3] : {}),
    kind: i % 2 === 0 ? "test_drive" : "build_price",
    name: `Fixture Person ${pad(i + 1)}`,
    phone: `+999 100 200 3${pad(i)}`,
    email: i % 5 === 0 ? null : `fixture.person${i + 1}@example.test`,
    city: i % 2 === 0 ? "Fixture City" : null,
    preferred_date: i % 2 === 0 ? "Next Saturday" : null,
    trim: i % 4 === 0 ? "Fixture trim" : null,
    colour: i % 4 === 0 ? "White" : null,
    source_host: "cars.example.test",
    status: ["new", "contacted", "booked", "closed"][i % 4],
    notes: i === 1 ? "Private staff note, never returned" : null,
  }));
}

export const maskPhone = (phone) => {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return "*********";
  return `${phone.trim().startsWith("+") ? "+" : ""}*******${digits.slice(-2)}`;
};
export const maskEmail = (email) => {
  if (email === null) return null;
  const tld = /\.([A-Za-z]{2,24})$/.exec(email.trim());
  return `${email.trim()[0]}***@***${tld ? `.${tld[1]}` : ""}`;
};

const refused = (message) => ({
  status: 400,
  body: { code: "22023", details: null, hint: null, message },
});
const cairoDay = (iso) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(iso));

const raise = (status, code, message) => ({
  status,
  body: { code, message, details: null, hint: null },
});
const WORDS = ["new", "contacted", "scheduled", "closed"];
const word = (status) => (status === "booked" ? "scheduled" : status);

/**
 * One older request and its changes, as supabase/migrations/20261231240000_daily_work.sql writes them: the
 * role first, then the arguments, then the row. `may`: whether the caller reads and changes leads. A reveal
 * counts with the new leads'. What changes is kept until reset, and the list shows it too.
 */
export function olderLeadsFake({ state, access }) {
  let changes = new Map();
  const changed = (id) => changes.get(id) ?? { timeline: [] };
  const rows = () =>
    legacyLeads(Date.now(), state.legacyLeads === "cars").map((l) => ({
      ...l,
      status: changed(l.id).status ?? l.status,
    }));
  const record = (id, status, entry) =>
    changes.set(id, {
      status,
      timeline: [
        ...changed(id).timeline,
        { id: `${id}-${changed(id).timeline.length}`, at: new Date().toISOString(), ...entry },
      ],
    });
  const rpcs = {
    admin_legacy_lead: (claims, a, l) => {
      const work = access(claims, "w");
      return {
        id: l.id,
        created_at: l.at,
        brand_id: l.brand_id,
        model_id: l.model_id,
        trim_name: l.trim,
        colour: l.colour,
        type: l.kind === "test_drive" ? "test_drive" : "quote",
        status: word(l.status),
        full_name: l.name,
        phone_masked: maskPhone(l.phone),
        email_masked: maskEmail(l.email),
        city: l.city,
        preferred_date: l.preferred_date,
        source_host: l.source_host,
        answers: work ? l.notes : null,
        answers_withheld: !work && l.notes !== null,
        can_work: work,
        can_reveal: true,
        timeline: changed(l.id).timeline.map(({ actor, ...t }) => ({
          from: null,
          to: null,
          ...t,
          note: work ? (t.note ?? null) : null,
          note_withheld: t.event === "note" && !work,
          actor_name: actor === claims.sub ? state.accounts.get(actor).profile.display_name : null,
        })),
      };
    },
    admin_reveal_legacy_lead_contact: (claims, a, l) => {
      const made = state.audit.filter(
        (r) => r.actor_id === claims.sub && r.action.startsWith("lead.reveal_"),
      );
      if (made.length >= 30)
        return raise(429, "PT429", "too many reveals: at most 30 an hour. Try again later");
      if (l[a.p_field] === null) return raise(404, "PT404", `this request has no ${a.p_field}`);
      state.audit.push({
        actor_id: claims.sub,
        action: `lead.reveal_${a.p_field}`,
        entity_id: String(l.id),
        after: { field: a.p_field },
      });
      return { field: a.p_field, value: l[a.p_field] };
    },
    admin_set_legacy_lead_status: (claims, a, l) => {
      if (!WORDS.includes(a.p_status) || !WORDS.includes(a.p_expected_status))
        return raise(400, "22023", "status must be new, contacted, scheduled or closed");
      const [from, to] = [word(l.status), a.p_status];
      if (from !== to && from !== a.p_expected_status)
        return raise(409, "PT409", "somebody else changed this first: look at it again");
      if (from !== to)
        record(l.id, to === "scheduled" ? "booked" : to, {
          event: "status_change",
          actor: claims.sub,
          from,
          to,
        });
      return { id: l.id, status: to, changed: from !== to };
    },
    admin_add_legacy_lead_note: (claims, a, l) => {
      record(l.id, l.status, { event: "note", actor: claims.sub, note: a.p_note });
      const { id, at } = changed(l.id).timeline.at(-1);
      return { id, at };
    },
  };
  /** The export (20261231340000_older_leads_export.sql): by numbers, and counted with the new leads'. */
  const exported = (claims, ids) => {
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 500)
      return raise(400, "22023", "ids must be 1 to 500 requests");
    const made = state.audit.filter((r) => r.actor_id === claims.sub && r.action === "lead.export");
    if (made.length >= 5)
      return raise(429, "PT429", "too many exports: at most 5 in 24 hours. Try again later");
    const mine = rows().filter((l) => ids.includes(l.id));
    if (mine.length === 0)
      return raise(404, "PT404", "no requests match, so there is nothing to export");
    const people = new Set(mine.map((l) => l.phone.replace(/\D/g, ""))).size;
    state.audit.push({
      actor_id: claims.sub,
      action: "lead.export",
      entity_id: null,
      after: { people, leads: mine.length, older: true, ids: mine.map((l) => l.id) },
    });
    return {
      status: 200,
      body: {
        leads: mine.length,
        people,
        consent_recorded: false,
        rows: mine.map((l) => ({
          id: l.id,
          created_at: l.at,
          brand_id: l.brand_id,
          model_id: l.model_id,
          trim_name: l.trim,
          colour: l.colour,
          type: l.kind === "test_drive" ? "test_drive" : "quote",
          legacy_kind: l.kind,
          status: word(l.status),
          full_name: l.name,
          phone: l.phone,
          email: l.email,
          city: l.city,
          preferred_date: l.preferred_date,
          source_host: l.source_host,
          answers: l.notes,
        })),
      },
    };
  };
  const EXPORT = "admin_export_legacy_leads";
  const READS = ["admin_legacy_lead", "admin_reveal_legacy_lead_contact"];
  return {
    rows,
    reset: () => void (changes = new Map()),
    /** Somebody else's change, for the tests. */
    change: (id, status) => record(id, status, { event: "status_change", actor: null }),
    handles: (name) => name === EXPORT || Object.hasOwn(rpcs, name),
    rpc(name, claims, args) {
      if (state.olderLead === "missing") return raise(404, "PGRST202", "no such function");
      if (!claims || !access(claims, READS.includes(name) ? "r" : "w"))
        return raise(403, "42501", "not allowed");
      if (state.legacyLeads === "down") return raise(500, "XX000", "down");
      if (name === EXPORT) return exported(claims, args.p_ids);
      const lead = rows().find((l) => l.id === args.p_id);
      if (!lead) return raise(404, "PT404", "no such request");
      const answer = rpcs[name](claims, args, lead);
      return answer.body ? answer : { status: 200, body: answer };
    },
  };
}

/** The function's answer to a caller already allowed to read leads: { status, body }. */
export function adminLegacyLeads(rows, args) {
  const { p_from, p_to, p_brand = null, p_limit = 50, p_offset = 0 } = args;
  const days = (Date.parse(p_to) - Date.parse(p_from)) / DAY_MS + 1;
  if (Number.isNaN(days)) return refused("from and to are required");
  if (days < 1) return refused("from must not be after to");
  if (days > 400) return refused(`the range is ${days} days: at most 400 days`);
  if (p_brand !== null && (p_brand.length < 1 || p_brand.length > 200))
    return refused("brand must be 1 to 200 characters");
  if (!(p_limit >= 1 && p_limit <= 200)) return refused("limit must be 1 to 200");
  if (!(p_offset >= 0 && p_offset <= 10000)) return refused("offset must be 0 to 10000");
  const matching = rows.filter((l) => {
    const day = cairoDay(l.at);
    return day >= p_from && day <= p_to && (p_brand === null || l.brand_id === p_brand);
  });
  return {
    status: 200,
    body: matching.slice(p_offset, p_offset + p_limit).map((l) => ({
      source: "legacy-configurator",
      legacy_id: String(l.id),
      created_at: l.at,
      brand_id: l.brand_id,
      model_id: l.model_id,
      trim_name: l.trim,
      colour: l.colour,
      type: l.kind === "test_drive" ? "test_drive" : "quote",
      status: l.status === "booked" ? "scheduled" : l.status,
      legacy_kind: l.kind,
      legacy_status: l.status,
      full_name: l.name,
      phone_masked: maskPhone(l.phone),
      email_masked: maskEmail(l.email),
      city: l.city,
      preferred_date: l.preferred_date,
      source_host: l.source_host,
      has_notes: (l.notes ?? "").trim().length > 0,
      consent_recorded: false,
      total_count: matching.length,
    })),
  };
}
