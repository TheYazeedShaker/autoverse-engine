import { AREA_LABELS, isPlatformRole, ROLE_LABELS, STAFF_AREAS } from "../auth/roles";
import type { Change } from "./sections";

// The change log in plain words. An Nmesis row already is a sentence; an Engine row is a table, an
// operation and the values before and after.

const THINGS: Record<string, string> = {
  "public.brands": "brand",
  "public.models": "model",
  "public.option_assignments": "model option",
  "public.configurator_configs": "configurator settings",
  "public.car_settings_versions": "car's setup and interactions",
  "accounts.organisation_brands": "client's brand",
  "public.profiles": "person's profile",
  "accounts.staff": "staff record",
  "public.staff_links": "link we hand out",
  "public.showrooms": "showroom",
  "public.showroom_versions": "published copy of a showroom",
  "app_auth.role_area_access": "role's access",
  "public.catalogue_imports": "copy of today's cars",
  "public.configurator_cars": "car's link to the configurator",
  "public.car_markets": "car's market",
  "public.trim_prices": "car's price",
};
const VERBS: Record<string, string> = { insert: "Added", update: "Changed", delete: "Removed" };

/** staff-admin's own rows: what was asked for, and it is done to a person. */
const STAFF_ACTIONS: Record<string, string> = {
  "staff_admin.invite": "Invited a person",
  "staff_admin.resend": "Sent an invite again",
  "staff_admin.switch_off": "Switched a person off",
  "staff_admin.switch_on": "Switched a person on",
  "staff_admin.reset_totp": "Reset a person's two-step sign-in",
  "staff_admin.sign_out": "Signed a person out everywhere",
  "staff_admin.change_role": "Changed a person's role",
};

/** The Leads page's own rows (A9): the act, never whose details they were. */
const LEAD_ACTIONS: Record<string, string> = {
  "lead.reveal_phone": "Revealed a lead's phone",
  "lead.reveal_email": "Revealed a lead's email",
  "lead.export": "Exported leads",
};

/** What was done to a client (A16). The row's target is the client, or the brand for a contact. */
const CLIENT_ACTIONS: Record<string, string> = {
  "client.added": "Added a client",
  "client.changed": "Changed a client's details",
  "client.archived": "Archived a client",
  "client.brought_back": "Brought a client back",
  "client.contact_changed": "Changed who to write to about a brand",
  "client.person_invited": "Invited a client's person",
  "client.person_asked_again": "Sent a client's person the invitation again",
  "client.person_role": "Changed the role of a client's person",
  "client.person_removed": "Removed a client's person",
  "contract.added": "Added a client's contract",
  "contract.changed": "Changed a client's contract",
  "contract.ended": "Ended a client's contract",
  "charge.added": "Added a charge for a client",
  "charge.changed": "Changed a client's charge",
  "charge.removed": "Removed a client's charge",
  "exception.added": "Gave a client an exception to its plan",
  "exception.changed": "Changed a client's exception to its plan",
  "exception.ended": "Ended a client's exception to its plan",
  "topup.added": "Added a client's top-up",
  "topup.corrected": "Took back a client's wrong top-up",
  "report.changed": "Changed the note on a client's monthly report",
  "report.send_asked": "Sent a client's monthly report",
  "report.sent": "A client's monthly report was sent",
  "report.not_sent": "A client's monthly report wasn't sent",
  "report.send_unknown": "A client's monthly report may not have arrived",
};

/** What was done to a brochure's page (A26). The row's target names the brochure. */
const BROCHURE_ACTIONS: Record<string, string> = {
  "brochure.published": "Published a brochure",
  "brochure.put_back": "Put an older version of a brochure back",
  "brochure.earlier_page": "Took a brochure back to its earlier page",
  "brochure.offline": "Took a brochure offline",
};

export interface ChangeLine {
  who: string;
  what: string;
  /** What it was done to; null when it has no name the person may read. */
  where: string | null;
}

/** "ops:leads" as "Operations · Leads". */
function roleAndArea(key: string | null): string | null {
  const [role = "", id = ""] = key?.split(":") ?? [];
  const area = STAFF_AREAS.find((a) => a === id);
  return (
    [isPlatformRole(role) ? ROLE_LABELS[role] : role, area ? AREA_LABELS[area] : id]
      .filter(Boolean)
      .join(" · ") || null
  );
}

export function changeLine(c: Change): ChangeLine {
  // A row with no area is an Nmesis one: its own words.
  if (c.area === null) return { who: c.actor ?? "Unknown", what: c.action, where: c.target };

  const who = c.actor_name ?? (c.actor_id ? "Staff member" : "System");
  const staffAction = STAFF_ACTIONS[c.action];
  if (staffAction) return { who, what: staffAction, where: c.entity_label };
  const clientAction = CLIENT_ACTIONS[c.action] ?? BROCHURE_ACTIONS[c.action];
  if (clientAction) return { who, what: clientAction, where: c.target };
  const leadAction = LEAD_ACTIONS[c.action];
  // An export's target is how many people it held; a reveal's is only the lead's id.
  if (leadAction)
    return { who, what: leadAction, where: c.action === "lead.export" ? c.target : null };
  const was = c.before?.deleted_at ?? null;
  const is = c.after?.deleted_at ?? null;
  const verb =
    c.action === "update" && was === null && is !== null
      ? "Deleted"
      : c.action === "update" && was !== null && c.after && is === null
        ? "Restored"
        : (VERBS[c.action] ?? "Changed");
  const thing = THINGS[c.entity_type ?? ""] ?? "record";
  // Two keys that are words themselves: "ops:leads", "<client id>:<brand>".
  const key =
    c.entity_type === "app_auth.role_area_access"
      ? roleAndArea(c.entity_id)
      : c.entity_type === "accounts.organisation_brands"
        ? (c.entity_id?.split(":")[1] ?? null)
        : null;
  return {
    who,
    what: `${verb} a ${thing}`.replace("a configurator", "configurator"),
    where: c.entity_label ?? key,
  };
}

const DAY = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "short",
});
const CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
});

/** Today's rows by the clock, older ones by the day (Cairo). */
export function clockOrDay(at: string, now: Date): string {
  const when = new Date(at);
  return DAY.format(when) === DAY.format(now) && now.getTime() - when.getTime() < 86_400_000
    ? CLOCK.format(when)
    : DAY.format(when);
}

export function ago(at: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(at).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`;
  return DAY.format(new Date(at));
}

/** A long text cut at a word, for a list. */
export function clip(text: string, max = 180): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 40)).trimEnd()}…`;
}
