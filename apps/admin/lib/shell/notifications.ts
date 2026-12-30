import { LEAD_TYPES } from "@autoverse/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { invoiceHref } from "../../app/finance/query";
import { carsHref } from "../../app/catalogue/query";
import { TYPE_WORDS } from "../../app/leads/lead-words";
import { leadsHref } from "../../app/leads/query";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { StaffArea } from "../auth/roles";
import type { StaffMember } from "../auth/decide";
import { shellCopy } from "../copy";
import { dayWords, num } from "../live/words";
import type { Logger } from "../log";
import { rowsOf } from "../overview/read";
import { ago } from "../overview/words";
import { marketName } from "./markets";

// Each role's notifications (public.admin_notifications), read with the page as the signed-in person. The
// database decides who is told of what and leaves out every requester's name, phone and email; here they only
// become words and links. Logs carry an outcome and a code, never a notification.

/** The roles the database has something for. Anyone else is never asked about, and has no bell for it. */
export const NOTIFIED: ReadonlySet<StaffMember["role"]> = new Set<StaffMember["role"]>([
  "superadmin",
  "sales",
  "finance",
  "ops",
  "marketing",
]);
/** What one read gives at most. */
export const NOTIFICATIONS_READ = 50;

const maybe = z.string().nullable();
const Rows = z.array(
  z.object({
    key: z.string(),
    kind: z.enum([
      "lead_new",
      "lead_waiting",
      "invoice_late",
      "tokens_low",
      "tokens_out",
      "brochure_check",
    ]),
    at: z.string(),
    urgent: z.boolean(),
    read: z.boolean(),
    lead: maybe,
    model_id: maybe,
    brand: maybe,
    car: maybe,
    market: maybe,
    lead_type: z.enum(LEAD_TYPES).nullable(),
    city: maybe,
    org_id: maybe,
    client: maybe,
    tokens_left: z.number().nullable(),
    until: maybe,
    renews: z.boolean().nullable(),
    invoice_number: maybe,
    changed_since: z.boolean().nullable(),
  }),
);
export type NotificationRow = z.output<typeof Rows>[number];

/** "missing": the database doesn't have it yet. null: it failed. */
export const readNotifications = (supabase: SupabaseClient, log: Logger) =>
  rowsOf(
    "notifications",
    Rows,
    log,
    async () =>
      await supabase
        .rpc("admin_notifications")
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing" as const,
  );

/** One as the browser gets it: words, and a link the person can open. */
export interface Notice {
  key: string;
  title: string;
  note: string;
  at: string;
  href: string | null;
  urgent: boolean;
  read: boolean;
}

const c = shellCopy.bell.notifications;

/** "Brand Car", or only the car when its name starts with the brand's. */
const carName = ({ brand, car }: NotificationRow) =>
  !car
    ? (brand ?? c.noCar)
    : !brand || car.toLowerCase().startsWith(brand.toLowerCase())
      ? car
      : `${brand} ${car}`;

function words(r: NotificationRow): {
  title: string;
  about: (string | null)[];
  href: string | null;
  area: StaffArea;
} {
  const market = r.market && marketName(r.market);
  const tokens = num(r.tokens_left ?? 0);
  const client = r.client ?? "";
  const clientHref = r.org_id && `/clients?client=${encodeURIComponent(r.org_id)}`;
  switch (r.kind) {
    case "lead_new":
    case "lead_waiting":
      return {
        title: (r.kind === "lead_new" ? c.leadNew : c.leadWaiting)(carName(r)),
        about: [r.lead_type && TYPE_WORDS[r.lead_type].label, r.city, market],
        href: r.lead && leadsHref({}, 1, r.lead),
        area: "leads",
      };
    case "invoice_late":
      return {
        title: c.invoiceLate(r.invoice_number ?? ""),
        about: [client, r.until && c.due(dayWords(r.until))],
        href: invoiceHref(r.key.split(":")[1] ?? ""),
        area: "finance",
      };
    case "tokens_low":
      return {
        title: c.tokensLow(client),
        about: [
          r.until ? c.leftUntil(tokens, dayWords(r.until)) : c.left(tokens),
          r.renews ? null : c.notRenewed,
        ],
        href: clientHref,
        area: "clients",
      };
    case "tokens_out":
      return {
        title: c.tokensOut(client),
        about: [r.renews ? r.until && c.moreAfter(dayWords(r.until)) : c.notRenewed],
        href: clientHref,
        area: "clients",
      };
    case "brochure_check":
      return {
        title: (r.changed_since ? c.brochureChanged : c.brochureComplete)(carName(r)),
        about: [market],
        href: r.model_id && carsHref({ car: r.model_id }),
        area: "catalogue",
      };
  }
}

export const toNotices = (
  rows: readonly NotificationRow[],
  open: ReadonlySet<StaffArea>,
  now: Date,
): Notice[] =>
  rows.map((r) => {
    const { title, about, href, area } = words(r);
    const note = [...about, ago(r.at, now)].filter(Boolean).join(" · ");
    return {
      key: r.key,
      title,
      note: note.charAt(0).toUpperCase() + note.slice(1),
      at: r.at,
      href: open.has(area) ? href : null,
      urgent: r.urgent,
      read: r.read,
    };
  });
