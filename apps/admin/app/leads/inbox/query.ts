import { LEAD_TYPES, type LeadType } from "@autoverse/types";
import { LEAD_STATUSES, type LeadStatus } from "../lead-words";
import { dayNumber, type SearchParams } from "../older-query";

// The inbox's filters, from the address bar (`?tab=inbox&type=…&status=…&from=…&to=…&page=…`), and the
// open lead (`&lead=<id>`). Closed lists, dates, a page number and an id only: nothing about a person
// ever goes in the address. A value that isn't one of those is dropped, and dates that can't be used
// say so. The market is not here: it is the top bar's (D32).

/** The database's own limits (inbox-read.test.ts keeps them in step). */
export const INBOX_MAX_DAYS = 400;
export const INBOX_PAGE_SIZE = 50;
const MAX_PAGE = 10_000 / INBOX_PAGE_SIZE + 1;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface InboxFilters {
  type: LeadType | null;
  status: LeadStatus | null;
  /** Both or neither: Cairo days, both included. */
  from: string | null;
  to: string | null;
}

export interface InboxQuery extends InboxFilters {
  /** 1 is the newest page. */
  page: number;
  badDates: boolean;
}

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null =>
  list.find((item) => item === value) ?? null;

export function parseInboxQuery(params: SearchParams): InboxQuery {
  const day = (value: unknown) => (typeof value === "string" ? dayNumber(value) : null);
  const [first, last] = [day(params.from), day(params.to)];
  const asked = Boolean(params.from || params.to);
  const usable =
    first !== null && last !== null && first <= last && last - first + 1 <= INBOX_MAX_DAYS;
  const page = typeof params.page === "string" && /^\d{1,4}$/.test(params.page);
  return {
    type: oneOf(LEAD_TYPES, params.type),
    status: oneOf(LEAD_STATUSES, params.status),
    from: usable ? (params.from as string) : null,
    to: usable ? (params.to as string) : null,
    page: page ? Math.min(MAX_PAGE, Math.max(1, Number(params.page))) : 1,
    badDates: asked && !usable,
  };
}

/** The open lead's id, or null: anything that isn't an id opens the list. */
export function parseLeadId(params: SearchParams): string | null {
  return typeof params.lead === "string" && UUID.test(params.lead) ? params.lead : null;
}

/** The address of a page of these filters, or of one lead that goes back to it. */
export function inboxHref(filters: InboxFilters, page = 1, leadId?: string): string {
  const params = new URLSearchParams({ tab: "inbox" });
  for (const key of ["type", "status", "from", "to"] as const)
    if (filters[key]) params.set(key, filters[key]);
  if (page > 1) params.set("page", String(page));
  if (leadId) params.set("lead", leadId);
  return `/leads?${params}`;
}

export function hasNextInboxPage(page: number, total: number): boolean {
  return page < MAX_PAGE && page * INBOX_PAGE_SIZE < total;
}
