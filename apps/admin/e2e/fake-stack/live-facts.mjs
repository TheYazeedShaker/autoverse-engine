// Today's configurator server's one read-only address, as its docs/new-admin.md says it answers. Made-up
// websites (.test) and the fixture cars' ids only. Never a key, a name or a note: the real one sends none.

export const LIVE_SECRET = "fixture-secret-for-the-live-facts";

const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

const sites = () => ({
  enforced: true,
  ours: ["studio.example.test"],
  allowed: [
    { host: "kestrane.example.test", since: "2026-12-01T10:00:00.000Z" },
    { host: "lumora.example.test", since: "2026-12-02T10:00:00.000Z" },
  ],
  blocked: ["copycat.example.test", "worse.example.test"],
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
