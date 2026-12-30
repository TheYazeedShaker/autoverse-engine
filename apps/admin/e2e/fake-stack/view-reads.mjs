// The reads of 20261231210000_view_reads.sql, as they answer each role: which interiors were opened, opens
// in the last hour and day, Amazon's budget, N-Gen support access and use against the plan. Made-up figures.
import { CLIENT_IDS } from "./clients.mjs";

const HOUR = 3_600_000;
const MINUTE = 60_000;
const opens = (at, brand_id, model_id, n) => ({
  at: new Date(at).toISOString(),
  brand_id,
  model_id,
  opens: n,
});

function live(empty) {
  const now = Date.now();
  const [hour, minute] = [now - (now % HOUR), now - (now % MINUTE)];
  const hours = Array.from({ length: 24 }, (_, i) => hour - (23 - i) * HOUR);
  return {
    now: new Date(now).toISOString(),
    minutes_from: new Date(minute - 59 * MINUTE).toISOString(),
    hours_from: new Date(hours[0]).toISOString(),
    newest: empty ? null : new Date(minute).toISOString(),
    minutes: empty
      ? []
      : [
          opens(minute - 50 * MINUTE, "fxa", "alpha-01", 7),
          opens(minute, "fixture-two", "beta", 4),
        ],
    // None at the third hour: an hour with no opens isn't there.
    hours: empty
      ? []
      : hours.flatMap((at, i) =>
          i === 2
            ? []
            : [
                opens(at, "fxa", "alpha-01", 10 + i),
                ...(i % 6 === 0 ? [opens(at, "fixture-two", "beta", 20)] : []),
              ],
        ),
  };
}

const interiors = ({ p_model }) =>
  p_model === "alpha-01"
    ? [
        { interior: "Tan_Leather", opens: 60 },
        { interior: "black", opens: 30 },
        { interior: null, opens: 10 },
      ]
    : [];

const budget = () => ({
  at: new Date().toISOString(),
  budget: { currency: "USD", amount: 200, spent: 150.5, forecast: 233.4 },
  month: { currency: "USD", from: "2026-12-01", to: "2026-12-30", total: 149.2 },
});

const READS = {
  admin_analytics_interiors: ["analytics", interiors],
  admin_analytics_live: ["analytics", (_, empty) => live(empty)],
  admin_finance_aws_budget: ["finance", (_, empty) => (empty ? null : budget())],
  admin_client_support_access: [
    "clients",
    () => [{ org_id: CLIENT_IDS.yearly, until: new Date(Date.now() + 48 * HOUR).toISOString() }],
  ],
  admin_client_limits: [
    "clients",
    () =>
      [
        ["yearly", "configurator.cars_max", 5, 3],
        ["yearly", "studio.seats", 3, 9],
        ["trial", "configurator.cars_max", 1, 3],
      ].map(([who, feature_key, used, allowed]) => ({
        org_id: CLIENT_IDS[who],
        feature_key,
        used,
        allowed,
      })),
  ],
};
export const VIEW_READS = Object.keys(READS);

const refusal = (status, code) => ({
  status,
  body: { code, message: "refused", details: null, hint: null },
});

/** `reads(area)`: whether the caller may read it. */
export function answerViewRead(mode, name, args, reads) {
  if (mode === "missing") return refusal(404, "PGRST202");
  const [area, answer] = READS[name];
  if (!reads(area)) return refusal(403, "42501");
  if (mode === "down") return refusal(500, "XX000");
  const empty = mode === "empty";
  const lists = ["admin_analytics_live", "admin_finance_aws_budget"];
  return { status: 200, body: empty && !lists.includes(name) ? [] : answer(args, empty) };
}
