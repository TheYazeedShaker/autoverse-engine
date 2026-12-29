import type { LeadDetailView } from "./types";

// Made-up people for the tests of one lead's page. Test-only: nothing the app runs imports this file.

export const NOW = Date.parse("2026-12-28T12:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

export const DETAIL: LeadDetailView = {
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
