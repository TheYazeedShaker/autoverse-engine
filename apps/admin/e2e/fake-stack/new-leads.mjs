// The fake's new leads (A9): made-up people, the six functions as
// supabase/migrations/20261229100000_leads_inbox.sql and 20261231220000_lead_reveal_readers.sql write them (the role check first, then the
// arguments, then the row), and the admin-mutate function's own handler in front of the four that
// change or give something. The full phones and emails exist only here, on the "database" side, so the
// tests can prove which answers carry them. This is not the database: SQL test 0042 checks that.
import { attemptLimiter } from "../../../../services/admin-mutate/limit.ts";
import { handle } from "../../../../services/admin-mutate/mutate.ts";
import { randomUUID } from "node:crypto";
import { maskEmail, maskPhone } from "./legacy-leads.mjs";

const HOUR = 3_600_000;
const TYPES = ["test_drive", "quote", "contact", "whatsapp", "reserve", "interest"];
const STATUSES = ["new", "contacted", "scheduled", "qualified", "won", "lost", "closed"];
const MARKETS = ["QX", "QY"];
const COUNT = 63;

const leadId = (n) => `00000000-0000-4000-8000-0000000a${String(n).padStart(4, "0")}`;

/** The stored rows, newest first, twelve hours apart. */
export function newLeads(now = Date.now()) {
  return Array.from({ length: COUNT }, (_, i) => {
    const created = new Date(now - i * 12 * HOUR - 60_000).toISOString();
    return {
      id: leadId(i + 1),
      created_at: created,
      full_name: `Fixture Lead ${String(i + 1).padStart(2, "0")}`,
      phone: `+999 300 400 5${String(i).padStart(2, "0")}`,
      email: i % 5 === 4 ? null : `fixture.lead${i + 1}@example.test`,
      city: i % 2 === 0 ? "Fixture City" : null,
      type: TYPES[i % 3 === 0 ? 0 : i % TYPES.length],
      status: STATUSES[i % STATUSES.length],
      market_code: MARKETS[i % MARKETS.length],
      brand_name: "Fixture Brand",
      model_name: i % 4 === 0 ? "Fixture Model" : null,
      trim_name: i % 4 === 0 ? "Fixture Trim" : null,
      preferred_time: i % 2 === 0 ? "Saturday morning" : null,
      reference: i === 0 ? "FX-1001" : null,
      source: i % 2 === 0 ? "consumer-form" : null,
      consent_text_version: "fixture-v1",
      consent_at: created,
      timeline: [
        { id: randomUUID(), at: created, kind: "captured", actor: null, source: "consumer-form" },
        ...(i === 1
          ? [{ id: randomUUID(), at: created, kind: "note", actor: "other", note: "Private words" }]
          : []),
      ],
    };
  });
}

const raise = (status, code, message) => ({
  status,
  body: { code, message, details: null, hint: null },
});
const bad = (message) => raise(400, "22023", message);
const cairoDay = (at) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(at));
const people = (rows) => new Set(rows.map((l) => l.phone.replace(/\D/g, ""))).size;

export function newLeadsFake({ state, access, canExecute }) {
  let rows = newLeads();
  const limiter = attemptLimiter();

  function matching(a) {
    if (a.p_market != null && !/^[A-Z]{2}$/.test(a.p_market))
      return bad("market must be a two-letter code");
    if (a.p_type != null && !TYPES.includes(a.p_type)) return bad("type is not a lead type");
    if (a.p_status != null && !STATUSES.includes(a.p_status))
      return bad("status is not a lead status");
    if ((a.p_from == null) !== (a.p_to == null)) return bad("from and to are required");
    return rows.filter(
      (l) =>
        (a.p_market == null || l.market_code === a.p_market) &&
        (a.p_type == null || l.type === a.p_type) &&
        (a.p_status == null || l.status === a.p_status) &&
        (a.p_from == null ||
          (cairoDay(l.created_at) >= a.p_from && cairoDay(l.created_at) <= a.p_to)),
    );
  }

  const listed = (l) => ({
    id: l.id,
    created_at: l.created_at,
    full_name: l.full_name,
    phone_masked: state.newLeads === "unmasked" ? l.phone : maskPhone(l.phone),
    city: l.city,
    type: l.type,
    status: l.status,
    market_code: l.market_code,
    // "cars": they are about a car the figures' cars hold (catalogue.mjs, FIGURE_CARS).
    brand_name: state.newLeads === "cars" ? "FXA QX" : l.brand_name,
    model_name: state.newLeads === "cars" ? "Alpha One" : l.model_name,
    source: l.source,
  });

  /** The caller's own reveals or exports so far, from the audit rows, as the database counts them. */
  const made = (claims, action) =>
    state.audit.filter((r) => r.actor_id === claims.sub && r.action.startsWith(action)).length;
  const audit = (claims, action, entity_id, after) =>
    state.audit.push({ actor_id: claims.sub, action, entity_id, after });

  const rpcs = {
    admin_leads: (claims, a) => {
      const found = matching(a);
      if (!Array.isArray(found)) return found;
      const { p_limit = 50, p_offset = 0 } = a;
      if (!(p_limit >= 1 && p_limit <= 100)) return bad("limit must be 1 to 100");
      const inMarket = rows.filter((l) => a.p_market == null || l.market_code === a.p_market);
      const today = inMarket.filter((l) => cairoDay(l.created_at) === cairoDay(Date.now()));
      const drives = (from, to) =>
        inMarket.filter((l) => {
          const day = cairoDay(l.created_at);
          return (
            l.type === "test_drive" &&
            day > cairoDay(Date.now() - from * 24 * HOUR) &&
            day <= cairoDay(Date.now() - to * 24 * HOUR)
          );
        }).length;
      const byType = {};
      for (const l of today) byType[l.type] = (byType[l.type] ?? 0) + 1;
      return {
        status: 200,
        body: {
          total: found.length,
          people: people(found),
          can_work: access(claims, "w"),
          kpis: {
            new_today: today.length,
            new_today_by_type: byType,
            awaiting_first_contact: inMarket.filter((l) => l.status === "new").length,
            test_drives_7_days: drives(7, 0),
            test_drives_7_days_before: drives(14, 7),
          },
          leads: found.slice(p_offset, p_offset + p_limit).map(listed),
        },
      };
    },
    admin_lead: (claims, a) => {
      const lead = rows.find((l) => l.id === a.p_id);
      if (!lead) return raise(404, "PT404", "no such lead");
      const work = access(claims, "w");
      return {
        status: 200,
        body: {
          ...listed(lead),
          email_masked: maskEmail(lead.email),
          trim_name: lead.trim_name,
          preferred_time: lead.preferred_time,
          reference: lead.reference,
          consent_text_version: lead.consent_text_version,
          consent_at: lead.consent_at,
          can_work: work,
          // "no-reveal": the database before 20261231220000_lead_reveal_readers.sql.
          ...(state.newLeads === "no-reveal" ? {} : { can_reveal: true }),
          timeline: lead.timeline.map((t) => ({
            id: t.id,
            at: t.at,
            event: t.kind,
            from: t.from ?? null,
            to: t.to ?? null,
            source: t.source ?? null,
            note: t.kind === "note" && work ? t.note : null,
            note_withheld: t.kind === "note" && !work,
            by_staff: t.actor !== null,
            actor_name:
              t.actor === claims.sub ? state.accounts.get(t.actor).profile.display_name : null,
          })),
        },
      };
    },
    admin_reveal_lead_contact: (claims, a) => {
      if (!["phone", "email"].includes(a.p_field)) return bad("field must be phone or email");
      if (made(claims, "lead.reveal_") >= 30)
        return raise(429, "PT429", "too many reveals: at most 30 an hour. Try again later");
      const value = rows.find((l) => l.id === a.p_id)?.[a.p_field];
      if (value === undefined) return raise(404, "PT404", "no such lead");
      if (value === null) return raise(404, "PT404", `this lead has no ${a.p_field}`);
      audit(claims, `lead.reveal_${a.p_field}`, a.p_id, { field: a.p_field });
      return { status: 200, body: { field: a.p_field, value } };
    },
    admin_export_leads: (claims, a) => {
      if (made(claims, "lead.export") >= 5)
        return raise(429, "PT429", "too many exports: at most 5 in 24 hours. Try again later");
      const found = matching(a);
      if (!Array.isArray(found)) return found;
      if (found.length === 0)
        return raise(404, "PT404", "no leads match, so there is nothing to export");
      audit(claims, "lead.export", null, { people: people(found), leads: found.length });
      return {
        status: 200,
        body: {
          leads: found.length,
          people: people(found),
          rows: found.map(({ id: _id, timeline: _timeline, ...l }) => l),
        },
      };
    },
    admin_set_lead_status: (claims, a) => {
      if (!STATUSES.includes(a.p_status)) return bad("status is not a lead status");
      const lead = rows.find((l) => l.id === a.p_id);
      if (!lead) return raise(404, "PT404", "no such lead");
      const changed = lead.status !== a.p_status;
      if (changed) {
        lead.timeline.push({
          id: randomUUID(),
          at: new Date().toISOString(),
          kind: "status_change",
          actor: claims.sub,
          from: lead.status,
          to: a.p_status,
        });
        lead.status = a.p_status;
      }
      return { status: 200, body: { id: lead.id, status: lead.status, changed } };
    },
    admin_add_lead_note: (claims, a) => {
      const lead = rows.find((l) => l.id === a.p_id);
      if (!lead) return raise(404, "PT404", "no such lead");
      const entry = {
        id: randomUUID(),
        at: new Date().toISOString(),
        kind: "note",
        actor: claims.sub,
        note: a.p_note,
      };
      lead.timeline.push(entry);
      return { status: 200, body: { id: entry.id, at: entry.at } };
    },
  };
  const READS = ["admin_leads", "admin_lead", "admin_reveal_lead_contact"];
  const WRITES = new Set(Object.keys(rpcs).filter((n) => !READS.includes(n)));

  return {
    reset: () => void (rows = newLeads()),
    /** Whether the function is one of the six. */
    handles: (name) => Object.hasOwn(rpcs, name),
    rpc(name, claims, args) {
      if (state.newLeads === "missing") return raise(404, "PGRST202", "no such function");
      if (!canExecute(claims, `public.${name}`) || !access(claims, WRITES.has(name) ? "w" : "r"))
        return raise(403, "42501", "not allowed");
      if (state.newLeads === "down") return raise(500, "XX000", "down");
      if (state.newLeads === "empty") rows = [];
      return rpcs[name](claims, args);
    },
    /** The admin-mutate function; null: the connection drops. */
    serve(request) {
      if (state.adminMutate === "missing")
        return Response.json(
          { code: "NOT_FOUND", message: "Requested function was not found" },
          { status: 404 },
        );
      if (state.adminMutate === "drop") return null;
      return handle(request, {
        supabaseUrl: state.url,
        anonKey: "sb_publishable_fixture",
        allowedOrigins: ["http://localhost:3100"],
        fetch,
        log: (level, event, fields) => state.functionLog.push({ level, event, ...fields }),
        limiter,
      });
    },
  };
}
