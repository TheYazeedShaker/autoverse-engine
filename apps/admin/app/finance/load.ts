import type { StaffMember } from "../../lib/auth/decide";
import type { StaffArea } from "../../lib/auth/roles";
import { requestLogger, serverClient } from "../../lib/auth/server";
import type { Read } from "../../lib/commercial/read";
import { dateIn } from "../../lib/overview/figures";
import { mayRead } from "../../lib/overview/read";
import { openAreas } from "../../lib/shell/open-areas";
import { parseAnalyticsQuery } from "../analytics/query";
import { configuratorOrigin } from "../catalogue/configurator";
import type { ClientRow } from "../clients/read";
import { requestClients } from "../clients/request";
import { lastMonths, type Where } from "./model";
import {
  readCosts,
  readExceptions,
  readInvoices,
  readInvoiceTotals,
  readRates,
  readRevenue,
  readTokens,
  type CostRow,
  type ExceptionRow,
  type Invoices,
  type RateRow,
  type RevenueRow,
  type TokensRow,
  type TotalsRow,
} from "./read";

// Everything the Finance page reads, together: the whole company, so no market. Each part stands alone: one
// that couldn't be read is a gap that says so, never a 0. The names and contracts are the Clients page's read.

/** How far ahead the page looks, as the Clients page and the current admin do. */
export const SOON_DAYS = 60;
export const MONTHS = 12;

export interface FinanceData {
  today: string;
  /** This month first. */
  months: string[];
  invoices: Read<Invoices>;
  /** This month's invoiced and paid; what is owed and late as it stands now. */
  totals: Read<TotalsRow[]>;
  revenue: Read<RevenueRow[]>;
  tokens: Read<TokensRow[]>;
  costs: Read<CostRow[]>;
  exceptions: Read<ExceptionRow[]>;
  clients: Read<ClientRow[]>;
  /** null: costs and rates can't be changed here, or not by this person. */
  rates: Read<RateRow[]> | null;
  /** The same rates, for the totals in dollars; null: admin_finance_usd is off, and nothing is converted. */
  usd: Read<RateRow[]> | null;
  open: ReadonlySet<StaffArea>;
  where: Where;
}

/**
 * Where this person can go from an invoice or a contract, and what they may change there. `here`:
 * admin_invoices_edit is on.
 */
export async function loadWhere(staff: StaffMember, here: boolean): Promise<Where> {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [open, editor] = await Promise.all([
    openAreas(staff),
    mayRead(supabase, staff, "finance", log, "w"),
  ]);
  return {
    origin: configuratorOrigin(),
    editor: editor === true,
    here,
    clients: open.has("clients"),
  };
}

/** `changes`: admin_finance_edit is on. `here`: admin_invoices_edit is. `usd`: admin_finance_usd is. */
export async function loadFinance(
  staff: StaffMember,
  changes: boolean,
  here: boolean,
  usd: boolean,
): Promise<FinanceData> {
  const [supabase, log, now] = [await serverClient(), await requestLogger(), new Date()];
  const today = dateIn("Africa/Cairo", now);
  const months = lastMonths(today, MONTHS);
  const year = { p_from: months.at(-1) ?? today, p_to: today };
  const month = parseAnalyticsQuery({}, now);
  const [invoices, totals, revenue, tokens, costs, exceptions, clients, open, where, rates] =
    await Promise.all([
      readInvoices(supabase, log),
      readInvoiceTotals(supabase, { p_from: months[0] ?? today, p_to: today }, log),
      readRevenue(supabase, year, log),
      readTokens(supabase, { p_from: month.from, p_to: month.to }, log),
      readCosts(supabase, year, log),
      readExceptions(supabase, SOON_DAYS, log),
      requestClients(),
      openAreas(staff),
      loadWhere(staff, here),
      changes || usd ? readRates(supabase, log) : null,
    ]);
  return {
    today,
    months,
    invoices,
    totals,
    revenue,
    tokens,
    costs,
    exceptions,
    clients,
    open,
    where,
    rates: changes && where.editor ? rates : null,
    usd: usd ? rates : null,
  };
}
