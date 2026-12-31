// Today's configurator server's read-only address and the one that changes a website, as its docs/new-admin.md says they answer. Made-up
// websites (.test) and the fixture cars' ids only. Never a key, a name or a note: the real one sends none.

export const LIVE_SECRET = "fixture-secret-for-the-live-facts";

const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

const OURS = ["studio.example.test"];
const first = () => ({
  allowed: [
    { host: "kestrane.example.test", since: "2026-12-01T10:00:00.000Z" },
    { host: "lumora.example.test", since: "2026-12-02T10:00:00.000Z" },
  ],
  blocked: ["copycat.example.test", "worse.example.test"],
});
/** The two lists, kept until reset. */
let lists = first();
/** Who the changes were said to be by, oldest first. */
let changedBy = [];
export const resetWebsites = () => ([lists, changedBy] = [first(), []]);
export const websitesChangedBy = () => changedBy;

const sites = () => ({
  enforced: true,
  ours: OURS,
  allowed: lists.allowed,
  blocked: lists.blocked,
  attempts: [
    { host: null, count: 343, firstAt: "2026-12-05T10:00:00.000Z", lastAt: ago(1), lastCar: null },
    {
      host: "www.copycat.example.test",
      count: 474,
      firstAt: "2026-12-05T10:00:00.000Z",
      lastAt: "2026-12-29T10:00:00.000Z",
      lastCar: { brand: "lumora", model: "car-2" },
    },
    {
      host: "passing.example.test",
      count: 1,
      firstAt: "2026-12-06T10:00:00.000Z",
      lastAt: "2026-12-06T10:00:00.000Z",
      lastCar: null,
    },
  ],
});

const car = (brand, model, more) => ({
  brand,
  model,
  protected: false,
  reason: "off",
  needsRetry: false,
  ownSetting: null,
  brandOn: false,
  keyVersion: null,
  keyMadeAt: null,
  picturesAt: null,
  ...more,
});
const done = (keyVersion, more) => ({
  protected: true,
  reason: null,
  brandOn: true,
  keyVersion,
  keyMadeAt: "2026-11-29T10:00:00.000Z",
  picturesAt: "2026-11-30T10:00:00.000Z",
  ...more,
});

const protection = () => ({
  known: true,
  keyDates: true,
  cars: [
    car("kestrane", "car-1", done(1)),
    car("lumora", "car-2", done(2, { needsRetry: true })),
    car("lumora-qy", "car-2", { reason: "failed", keyVersion: 1 }),
    car("lumora", "car-3", {}),
  ],
});

const covers = (listed, host) => host === listed || host.endsWith(`.${listed}`);

/**
 * One website changed. `mode`: on, off, not_saved, lost (nothing was saved, and no answer) or missing (an older
 * server). null: the connection drops.
 */
export function changeWebsites(mode, authorization, { change, website, was, by }) {
  if (authorization !== `Bearer ${LIVE_SECRET}`)
    return { status: 401, body: { error: "unauthorised" } };
  const no = (status, error) => ({ status, body: { error } });
  if (mode === "missing") return no(404, "Not found");
  if (mode === "off") return no(503, "off");
  if (mode === "lost") return null;
  const now = {
    allowed: lists.allowed.some((a) => a.host === website),
    blocked: lists.blocked.includes(website),
  };
  const list = change === "block" || change === "unblock" ? "blocked" : "allowed";
  const wanted = change === "allow" || change === "block";
  if (now[list] === wanted) return { status: 200, body: { ok: true, changed: false } };
  if (now.allowed !== was.allowed || now.blocked !== was.blocked) return no(409, "changed");
  if (change === "block" && OURS.some((own) => covers(website, own) || covers(own, website)))
    return no(409, "ours");
  if (
    change === "block" &&
    lists.allowed.some((a) => a.host !== website && covers(website, a.host))
  )
    return no(409, "covers_allowed");
  if (change === "allow" && lists.blocked.some((b) => covers(b, website)))
    return no(409, "blocked");
  if (wanted && website === "com.example") return no(422, "invalid");
  if (mode === "not_saved") return no(502, "not_saved");
  if (change === "allow")
    lists.allowed = [...lists.allowed, { host: website, since: new Date().toISOString() }];
  if (change === "stop_allowing") lists.allowed = lists.allowed.filter((a) => a.host !== website);
  if (change === "block") lists.blocked = [...lists.blocked, website];
  if (change === "unblock") lists.blocked = lists.blocked.filter((b) => b !== website);
  changedBy.push(by);
  return { status: 200, body: { ok: true, changed: true } };
}

export function answerLive(mode, authorization, part) {
  if (authorization !== `Bearer ${LIVE_SECRET}`)
    return { status: 401, body: { error: "Not allowed." } };
  if (mode === "down") return { status: 503, body: { error: "down" } };
  const answer = { version: 1, at: new Date().toISOString() };
  // Both when none is named, as the real one answers.
  if (part === "sites" || part === null) {
    answer.sites = sites();
    if (mode === "not-enforced") Object.assign(answer.sites, { enforced: false, attempts: [] });
    if (mode === "empty")
      Object.assign(answer.sites, { ours: [], allowed: [], blocked: [], attempts: [] });
  }
  if (part === "protection" || part === null)
    answer.protection =
      mode === "starting" ? { known: false, keyDates: false, cars: [] } : protection();
  return { status: 200, body: answer };
}
