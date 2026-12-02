// Which adopted tables get a staff-read policy in DB-1 (A1), and which get none yet.
//
// ADR 0027 point 5: adopted tables get staff policies only, until `brand_uuid` is filled. ADR 0032
// item 10: reads of personal data and money are area-aware, through `app_auth.staff_may(area,
// 'r')`, which arrives with the role x area table in DB-2 (A2). So the lead and finance tables
// (prices, costs and subscriptions included) and the invitation token hashes get no staff-read
// policy here: A2 adds their area-aware ones. Two more get none at all:
//
//   - ops.frame_keys holds wrapped frame keys. No staff role ever reads it (data.md §5.4); only the
//     configurator server, through the service role.
//   - analytics.events is the raw configurator stream, the highest-volume table. Staff read the
//     rollups, never raw rows (data.md §5.5). Leaving it out also keeps CREATE POLICY's lock off
//     the one table the configurator server writes to on every visitor action.
//
// In A1 no adopted table is granted to `authenticated` at all, so every policy here is inert until
// a later PR grants SELECT: the policy decides what that grant can reach before it exists.

/** Tables left without a staff-read policy in A1, with the reason the report prints. */
export const NO_STAFF_READ = new Map([
  ["ops.frame_keys", "wrapped keys: configurator server only"],
  ["analytics.events", "raw stream: staff read the rollups"],
  ["ops.leads", "personal data: area-aware read in A2"],
  ["accounts.invoices", "money: area-aware read in A2"],
  ["accounts.invoice_lines", "money: area-aware read in A2"],
  ["accounts.invoice_counters", "money: area-aware read in A2"],
  ["accounts.payments", "money: area-aware read in A2"],
  ["accounts.price_book", "money and bank details: area-aware read in A2"],
  ["accounts.cost_entries", "money: area-aware read in A2"],
  ["accounts.fx_rates", "money: area-aware read in A2"],
  ["accounts.credit_packs", "money: area-aware read in A2"],
  ["accounts.subscriptions", "money (prices): area-aware read in A2"],
  ["accounts.subscription_items", "money (unit prices): area-aware read in A2"],
  ["accounts.usage_ledger", "money (provider costs): area-aware read in A2"],
  ["accounts.invitations", "invitation token hashes: area-aware read in A2"],
]);

/** The policy name for a table's staff read. */
export function staffReadPolicyName(table) {
  return `${table}_staff_read`;
}

/** The policy as pg_dump deparses it, so a later dump compares equal to the migration. */
export function staffReadPolicySql(schema, table, quote) {
  return (
    `CREATE POLICY ${quote(staffReadPolicyName(table))} ON ${quote(schema)}.${quote(table)} ` +
    `FOR SELECT TO authenticated USING (( SELECT app_auth.is_autoverse_staff() AS is_autoverse_staff));`
  );
}
