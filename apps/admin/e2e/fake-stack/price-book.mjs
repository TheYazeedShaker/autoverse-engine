// Fixtures for public.admin_price_book (A15), as the migration's function answers: our own details and
// the bank details withheld from a role that may not change finance. Made-up figures and details only.

const ROWS = [
  ["credit_retail", 0.12, "What one credit sells for (USD)"],
  ["credit_pack_credits", 1000, "Credits in a pack"],
  ["credit_pack_months", 3, "Months a pack lasts"],
  ["extra_configurator.starter", 277.7, "Extra car a month — Starter (USD)"],
  ["extra_seat", 40, "Extra Studio seat a month (USD)"],
  ["trial_days_default", 7, "Days a trial runs by default"],
  ["trial_tokens", 1000, "Tokens a trial gives"],
  ["topup_validity_months", 6, "Months a top-up is kept from its purchase date"],
  [
    "topup_packs",
    [
      { tokens: 10000, price: 377 },
      { tokens: 50000, price: 1377.5 },
    ],
    "Top-up sizes (tokens) and prices (USD)",
  ],
  ["invoice_tax_rate", 0.14, "Tax on an invoice (%)"],
  ["invoice_due_days", 14, "Days a client has to pay"],
  [
    "invoice_from",
    { name: "Fixture House", address: "1 Fixture Street", tax_id: "TAX-FIXTURE", email: "" },
    "Our own details, as they print on an invoice",
  ],
  [
    "invoice_bank_usd",
    { bank: "Fixture Bank", account_name: "Fixture House", iban: "XX00FIXTURE0000000000000000" },
    "Where a dollar invoice is paid",
  ],
  ["invoice_bank_egp", { bank: "", iban: "" }, "Where a pound invoice is paid"],
  ["somewhere_new", 5, "A figure added later"],
];

export function adminPriceBook(role, empty = false) {
  const all = role !== "advisor";
  return (empty ? [] : ROWS).map(([key, value, label], i) => {
    const open = all || typeof value === "number" || key === "topup_packs";
    return {
      key,
      value: open ? value : null,
      value_withheld: !open,
      label,
      sort: 10 * (i + 1),
      updated_at: "2026-12-01T10:00:00+00:00",
    };
  });
}
