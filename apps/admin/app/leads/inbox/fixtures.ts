import type { InboxKpis, LeadDetailView, LeadListItem } from "./types";

// Made-up people for the inbox's tests. Test-only: nothing the app runs imports this file.

export const NOW = Date.parse("2026-12-28T12:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

export const LEADS: LeadListItem[] = [
  {
    id: "00000000-0000-4000-8000-00000000a001",
    name: "Fixture Person One",
    phoneMasked: "+*******21",
    city: "Fixture City",
    type: "test_drive",
    brand: "Fixture Brand",
    model: "Fixture Model A",
    source: "consumer-form",
    status: "new",
    createdAt: ago(360),
  },
  {
    id: "00000000-0000-4000-8000-00000000a002",
    name: "Fixture Person Two",
    phoneMasked: "+*******10",
    city: null,
    type: "quote",
    brand: "Fixture Brand",
    model: null,
    source: null,
    status: "contacted",
    createdAt: ago(2 * 24 * 60),
  },
  {
    id: "00000000-0000-4000-8000-00000000a003",
    name: "Fixture Person Three",
    phoneMasked: "+*******43",
    city: "Fixture Town",
    type: "interest",
    brand: "Fixture Brand",
    model: "Fixture Model B",
    source: "consumer-form",
    status: "qualified",
    createdAt: ago(12),
  },
];

export const KPIS: InboxKpis = {
  newToday: 14,
  newTodayByType: [
    { type: "test_drive", count: 9 },
    { type: "quote", count: 3 },
    { type: "interest", count: 2 },
  ],
  awaitingFirstContact: 5,
  testDrives: 59,
  testDrivesBefore: 50,
};

export const DETAIL: LeadDetailView = {
  ...(LEADS[0] as LeadListItem),
  emailMasked: "f***@***.test",
  trim: "Fixture Trim",
  preferredTime: "Saturday 10:00–12:00",
  reference: "FX-1001",
  consentAt: ago(360),
  consentVersion: "fixture-v1",
  timeline: [
    { id: "t1", at: ago(360), text: "Lead created from the test-drive form", who: null },
    { id: "t2", at: ago(60), text: "Called, no answer.\nWill try again.", who: "Fixture ops" },
  ],
};
