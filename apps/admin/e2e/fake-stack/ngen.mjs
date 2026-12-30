// The fake's N-Gen figures (A19b): public.admin_ngen_analytics as its migration writes it, over made-up
// work. The clients are the Clients page's fixtures, and the cars the figures' (catalogue.mjs). Every
// amount and name is made here, on the "database" side, so the tests can prove who is sent one.
import { CLIENT_IDS } from "./clients.mjs";

const DAY_MS = 86_400_000;
const cairoDay = (daysAgo) =>
  new Date(Date.now() - daysAgo * DAY_MS).toLocaleDateString("en-CA", {
    timeZone: "Africa/Cairo",
  });

export const NGEN_PEOPLE = {
  "00000000-0000-4000-8000-0000000e0001": "Fixture Maker One",
  "00000000-0000-4000-8000-0000000e0002": "Fixture Maker Two",
  "00000000-0000-4000-8000-0000000e0003": "Fixture Colleague",
};
const [ONE, TWO, OURS] = Object.keys(NGEN_PEOPLE);
export const TOKEN_USD = 0.025;

const made = (daysAgo, org, actor, n, more = {}) => ({
  day: cairoDay(daysAgo),
  org,
  actor,
  action: "Key visual",
  tool: "key_visual",
  size: "2k",
  wide: null,
  car: "FXA QX Alpha One",
  n,
  tokens: 24 * n,
  usd: 0.17 * n,
  plan_usd: 0.07 * n,
  ...more,
});
const { yearly, openTrial, ours } = CLIENT_IDS;
const FIXTURE_TWO = { car: "Fixture Two Beta 9" };

const groups = () => [
  made(0, yearly, ONE, 4),
  made(2, yearly, ONE, 6, { size: "4k" }),
  made(2, yearly, TWO, 3, { ...FIXTURE_TWO, tool: "refine" }),
  // A check of a picture: its cost, and no picture.
  made(2, yearly, ONE, 6, { action: "Key visual check", tokens: 0, usd: 0.06, plan_usd: null }),
  made(9, openTrial, TWO, 5, { car: "Some Other Car", size: null, wide: 3840 }),
  made(40, yearly, ONE, 11, { car: null }),
  made(1, ours, OURS, 50, { tokens: 0 }),
];
const failure = (daysAgo, org, actor, reason, action = "Key visual") => ({
  at: new Date(Date.now() - daysAgo * DAY_MS - 60_000).toISOString(),
  org,
  actor,
  action,
  reason,
});
const failed = (busy) => [
  failure(0, yearly, ONE, "quota"),
  failure(0, yearly, ONE, "quota", "Key visual check"),
  failure(3, openTrial, TWO, null, "Upscale 4K"),
  failure(3, ours, OURS, "safety"),
  ...(busy ? Array.from({ length: 24 }, () => failure(1, yearly, TWO, "timeout")) : []),
];
/** A client's tokens left. */
const having = (left) => ({ left });
const client = (id, name, more) => ({
  id,
  name,
  internal: false,
  status: "active",
  ends: null,
  week: 0,
  used: 0,
  ...having(5000),
  period_to: cairoDay(-60),
  ...more,
});
const clients = () => [
  client(ours, "Fixture House", {
    internal: true,
    status: null,
    used: null,
    left: null,
    period_to: null,
  }),
  client(yearly, "Fixture Motors", { week: 312, used: 1240, ...having(11_760) }),
  client(openTrial, "Open Trial Cars", {
    status: "trial",
    week: 350,
    used: 616,
    ...having(384),
    period_to: null,
  }),
];

const refuse = (status, code, message) => ({
  status,
  body: { code, message, details: null, hint: null },
});

export function answerNgen(mode, { p_days = 30, p_org_id = null }, { allowed, money, names }) {
  if (mode === "missing") return refuse(404, "PGRST202", "no such function");
  if (!allowed) return refuse(403, "42501", "not allowed");
  if (!(p_days >= 1 && p_days <= 120)) return refuse(400, "22023", "days must be 1 to 120");
  if (mode === "down") return refuse(500, "XX000", "down");
  if (mode === "none") return { status: 200, body: null };
  const mine = (org) => p_org_id === null || org === p_org_id;
  const since = cairoDay(p_days - 1);
  const empty = mode === "empty";
  const work = empty ? [] : groups().filter((g) => mine(g.org) && g.day >= since);
  const undone = empty ? [] : failed(mode === "busy").filter((f) => mine(f.org));
  const seen = new Set([...work, ...undone].map((r) => r.actor));
  return {
    status: 200,
    body: {
      days: p_days,
      money,
      names,
      groups: work.map(({ usd, plan_usd, ...g }) => (money ? { ...g, usd, plan_usd } : g)),
      failed: undone.toSorted((a, b) => b.at.localeCompare(a.at)),
      clients: clients()
        .filter((c) => mine(c.id))
        .map((c) => ({ ...c, name: names ? c.name : null })),
      people: names
        ? Object.fromEntries(Object.entries(NGEN_PEOPLE).filter(([id]) => seen.has(id)))
        : {},
      ...(money ? { token_usd: TOKEN_USD } : {}),
    },
  };
}
