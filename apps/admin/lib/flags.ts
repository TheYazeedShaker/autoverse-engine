import { PostHog } from "posthog-node";
import { cache } from "react";
import { logger } from "./log";

// Server-side feature flags (CLAUDE.md: flags default off, enforced server-side, with a verified
// kill path). Every failure mode resolves to OFF: no key configured, PostHog unreachable, a slow
// answer, an unexpected value. The same rules as apps/consumer/lib/flags.ts.

/** The subset of the PostHog client this module needs (lets tests pass a fake). */
export interface FlagClient {
  getAllFlags(
    distinctId: string,
    options?: { disableGeoip?: boolean },
  ): Promise<Record<string, unknown>>;
}

export const EVAL_OPTIONS = { disableGeoip: true } as const;

export const FLAGS = {
  /**
   * The whole admin app (A3a): every page, sign-in screen and auth route. Off, everything answers
   * 404. Evaluated for one fixed distinct id, so it is one switch for everyone: the admin is checked
   * before anyone is known, and a person's id must never decide whether sign-in exists.
   */
  adminPortal: "admin_portal",
  /** The Overview page (A6). Off, the home is the shell with its one line. */
  adminOverview: "admin_overview",
  /** The new Overview (A6), in the place of the first one. Off, the first one, by its own flag. */
  adminOverviewV2: "admin_overview_v2",
  /**
   * The Leads page (A9). Off, /leads is the shell with its one line and no lead is read. Evaluated
   * for the same fixed distinct id: one switch for everyone, on top of the area guard.
   */
  adminLeads: "admin_leads",
  /**
   * Working the older test-drive requests on the Leads page (A9, editing step 2): opening one, showing its
   * phone or email, its status and a note. Off, they are rows to read, and every action on one is refused.
   */
  adminOlderLeads: "admin_older_leads",
  /**
   * The Users page (A7b): the staff list and its actions on /staff, and the role table on /access.
   * Off, both show the shell with their one line, and every action is refused. One switch for everyone.
   */
  adminUsers: "admin_users",
  /** The Plans page and the price book (A20, view only). Off, both show the shell with their one line. */
  adminPlans: "admin_plans",
  /** The audit trail on /changes (A7b). Off, the shell with its one line, and the log isn't read. */
  adminChanges: "admin_changes",
  /** The Analytics page (A19b). Off, the shell with its one line, and no figure is read. */
  adminAnalytics: "admin_analytics",
  /** Its second tab, visits to the brochures and the showroom. Off, no tab and PostHog isn't asked. */
  adminPageVisits: "admin_page_visits",
  /**
   * "Our pages" in place of the second tab: the website, profile, pitch and pricing beside the brochures and
   * the showroom. Off, the second tab is as adminPageVisits has it. On, that flag still decides the tab.
   */
  adminOurPages: "admin_our_pages",
  /**
   * N-Gen's figures (A19b): Analytics' third tab, a client's AI Studio tab and two lines of the Overview.
   * Off, none of them is there and the figures aren't read.
   */
  adminNgenAnalytics: "admin_ngen_analytics",
  /** The Cars pages, view only (A12). Off, /catalogue is the shell with its one line and no car is read. */
  adminCars: "admin_cars",
  /** The cars' small pictures (A12). Off, every car is drawn, none is served and none can be made. */
  adminCarPictures: "admin_car_pictures",
  /**
   * Changing a car's and a brand's markets (A12, the first editing in the Catalogue). Off, the panel isn't
   * there, nothing of it is read, and every change is refused.
   */
  adminCarMarkets: "admin_car_markets",
  /**
   * Changing a car's prices and its Arabic name (A12). Off, its page has the table to look at, as before, nothing more
   * is read, and every change is refused.
   */
  adminCarPrices: "admin_car_prices",
  /** Changing a car's Setup and Interactions here (A12), for the cars that have moved. */
  adminSetupEdit: "admin_setup_edit",
  /**
   * Deleting a car or a brand from the Catalogue, and "Recently deleted" to bring it back (D8). Off, neither is
   * there, nothing of them is read, and every request is refused.
   */
  adminRecycleBin: "admin_recycle_bin",
  /**
   * "Your profile" (A7b): the account button opens it, the Overview asks for a missing name, and who may change
   * Staff can name somebody. Off, the button has its menu, as before, and none of it is there.
   */
  adminProfile: "admin_profile",
  /** The Clients page (A16, view only). Off, the shell with its one line, and no client is read. */
  adminClients: "admin_clients",
  /** Where it's shown, view only (A17). Off, the shell with its one line, and nothing is read. */
  adminDistribution: "admin_distribution",
  /**
   * Allowing and blocking a website on Where it's shown (A17), on top of admin_distribution. Off, the page opens the
   * current admin for it, and every change is refused.
   */
  adminDistributionEdit: "admin_distribution_edit",
  /** Whether pictures are protected, in the Catalogue (A19, view only). Off, it says nothing of it and nothing is read. */
  adminProtection: "admin_protection",
  /** The Brochures page, view only (A26). Off, the shell with its one line, and no brochure is read. */
  adminBrochures: "admin_brochures",
  /** The top bar's search and alert bell, on every page. Off, neither is there and nothing is read for them. */
  adminTopBar: "admin_top_bar",
  /** The Brochures page by what to do: finish, published, start next, by brand. Off, the table of before. */
  adminBrochuresV2: "admin_brochures_v2",
  /**
   * One brochure's own page, on top of admin_brochures: its draft, publishing it, putting an older version back and
   * taking it down (A26, D14). Off, the page isn't there, and every change is refused; the
   * list still leaves out what was taken offline.
   */
  adminBrochurePublish: "admin_brochure_publish",
  /**
   * Each role's notifications in the bell (A6), on top of admin_top_bar. Off, the bell has only the system's
   * alerts, for who reads System, and no notification is read.
   */
  adminRoleNotifications: "admin_role_notifications",
  /** The System page, view only (A7b). Off, the shell with its one line, and nothing is read. */
  adminSystem: "admin_system",
  /** Changing things on the System page (A7b). Off, the page is view only and every change is refused. */
  adminSystemEdit: "admin_system_edit",
  /** The Links page and its place in the menu. Off, neither is there and no link is read. */
  adminLinks: "admin_links",
  /** Changing clients, their brands and their people (A16). Off, the page is view only and every change is refused. */
  adminClientsEdit: "admin_clients_edit",
  /** Changing a client's contract, charges, exceptions and top-ups (A15). Off, they are view only and every change is refused. */
  adminContractsEdit: "admin_contracts_edit",
  /**
   * The clients' monthly report (A17a): its list and its tab on the Clients page, writing the note, sending it, and the
   * page a client's private link opens. Off, none of them is there, nothing is read and every action is refused.
   */
  adminClientReports: "admin_client_reports",
  /** The Finance page, view only (A22). Off, the shell with its one line, and no amount is read. */
  adminFinance: "admin_finance",
  /**
   * Changing typed costs and exchange rates on the Finance page (A22, editing step 2). Off, they can't be changed
   * there, no rate is read, and every action is refused.
   */
  adminFinanceEdit: "admin_finance_edit",
  /**
   * Making, changing, sending and voiding invoices, and payments, on the Finance page (A22, editing step 5). Off, the
   * page opens the current admin for them, nothing more is read, and every action is refused.
   */
  adminInvoicesEdit: "admin_invoices_edit",
  /**
   * One total in US dollars, and the profit by client, on the Finance page (A22). Off, the two currencies are beside
   * each other as before, and nothing more is read.
   */
  adminFinanceUsd: "admin_finance_usd",
} as const;

export const ADMIN_DISTINCT_ID = "admin-portal";

export const FLAG_TIMEOUT_MS = 1500;

let cached: FlagClient | null | undefined;

function defaultClient(): FlagClient | null {
  if (cached !== undefined) return cached;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  cached = key
    ? new PostHog(key, {
        host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com",
        flushAt: 1,
        flushInterval: 0,
      })
    : null;
  return cached;
}

function logFlagFailure(flag: string, reason: string, traceId?: string): void {
  logger("admin", traceId ?? crypto.randomUUID())("warn", "flag_eval_failed", { flag, reason });
}

type Flags = { flags: Record<string, unknown> } | { failed: string };

/** Every flag for a distinct id in one question, or why it couldn't be answered in time. */
export async function readFlags(
  client: FlagClient | null,
  distinctId: string,
  timeoutMs: number = FLAG_TIMEOUT_MS,
): Promise<Flags> {
  if (!client) return { failed: "no_posthog_key" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Flags>((resolve) => {
    timer = setTimeout(() => resolve({ failed: "timeout" }), timeoutMs);
  });
  try {
    return await Promise.race([
      client.getAllFlags(distinctId, EVAL_OPTIONS).then((flags) => ({ flags })),
      timeout,
    ]);
  } catch (err) {
    return { failed: err instanceof Error ? err.name : "unknown" };
  } finally {
    clearTimeout(timer);
  }
}

/** Asked once while a page renders, however many flags it looks at. Never kept past the request. */
const requestFlags = cache((distinctId: string) => readFlags(defaultClient(), distinctId));

/** True only when PostHog explicitly says the flag is on. */
export async function isFlagEnabled(
  flag: string,
  distinctId: string,
  traceId?: string,
  ask: (distinctId: string) => Promise<Flags> = requestFlags,
): Promise<boolean> {
  const answer = await ask(distinctId);
  if ("failed" in answer) {
    logFlagFailure(flag, answer.failed, traceId);
    return false;
  }
  return answer.flags[flag] === true;
}
