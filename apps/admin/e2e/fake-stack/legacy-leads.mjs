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
