// A contract fake of the parts of Supabase the admin uses, for tests on a machine with no Docker
// (CLAUDE.md, Gotchas): Auth (GoTrue), three PostgREST reads, and PostHog's flag endpoint. It follows
// the wire formats of the client libraries the admin ships (@supabase/auth-js and posthog-node at the
// locked versions) and the database's own rules from A2:
//   - access tokens are ES256 JWTs with a key id, served at /.well-known/jwks.json, so getClaims()
//     verifies them exactly as it does against a real project;
//   - TOTP codes are real RFC 6238 codes; enrolment returns a fresh secret;
//   - emailed links and Google use PKCE (S256), as the SSR client does;
//   - profiles are readable as their own row only (profiles_self_read), and staff_role_for applies
//     staff_role() (aal2, active, a staff role) and the role x area table parsed from A2's migration.
// It is not the database: A2's SQL tests in CI check the database itself.
//
// It models grants the way the live project has them: a role reads only what a migration grants it
// by name (grants.mjs reads them from supabase/migrations), because the live project's default
// privileges give anon and authenticated nothing on a new public table. A read that selects,
// filters on or orders by a column the JWT's role holds no SELECT on is refused as PostgREST
// refuses it: 42501, "permission denied for table <table>", 403 with an authenticated JWT and 401
// for anon; the RPC likewise without EXECUTE by name. Before this, the fake answered any column
// list, and that gap is how the browser tests passed while the live database refused the guard's
// own profile read. A new column or table in one of these reads needs its grant in a migration
// first (lib/grants/grants.contract.test.ts names any that lacks one).
//
//   node e2e/fake-stack/server.mjs [port]     (default 54399)
//
// Test-only control endpoints live under /__control. Nothing here is used outside the tests.
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
  verify,
} from "node:crypto";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURE_BRAND_MARKETS, fixtureAccounts, SECTION_READS } from "./fixtures.mjs";
import { ANALYTICS_READS, CAR_READS, LATE_READS } from "./analytics.mjs";
import { answerLive, changeWebsites, resetWebsites, websitesChangedBy } from "./live-facts.mjs";
import { answerCatalogue, CARS_ELSEWHERE, CATALOGUE_READS, CLIENT_OF_CARS } from "./catalogue.mjs";
import { linksFake } from "./links.mjs";
import { marketsFake } from "./markets.mjs";
import { pricesFake } from "./prices.mjs";
import { carSettingsFake } from "./car-settings.mjs";
import { recycleBinFake } from "./recycle-bin.mjs";
import { staffNamesFake } from "./staff-names.mjs";
import { answerPictures, isPictureCall } from "./car-pictures.mjs";
import { adminClient, adminClients } from "./clients.mjs";
import { adminPlans } from "./plans.mjs";
import { readGrants } from "./grants.mjs";
import { adminLegacyLeads, olderLeadsFake } from "./legacy-leads.mjs";
import { adminPriceBook } from "./price-book.mjs";
import { newLeadsFake } from "./new-leads.mjs";
import { notificationsFake } from "./notifications.mjs";
import { answerBrochures, OPEN_LIST } from "./brochures.mjs";
import { brochurePublishFake } from "./brochure-publish.mjs";
import { LIVE_SECRET } from "./live-facts.mjs";
import {
  answerFinance,
  answerMoneyServer,
  FINANCE_READS,
  FINANCE_WRITES,
  resetFinance,
  setMoneyServer,
  writeFinance,
} from "./finance.mjs";
import { answerNgen } from "./ngen.mjs";
import { answerQuery } from "./page-visits.mjs";
import { mayAccess, readRoleMatrix } from "./role-matrix.mjs";
import { staffAdminFake } from "./staff-admin.mjs";
import { clientEditFake } from "./client-edit.mjs";
import { clientReportsFake } from "./client-reports.mjs";
import { contractEditFake } from "./contract-edit.mjs";
import { answerSystem, SYSTEM_READS, systemWritesFake } from "./system.mjs";
import { answerViewRead, VIEW_READS } from "./view-reads.mjs";
import { randomSecret, verifyTotp } from "./totp.mjs";

/** The older leads (legacy-leads.mjs answers them). */
const OLDER_LEADS = { admin_legacy_leads: { area: "leads" } };

const b64url = (buf) => Buffer.from(buf).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);

export function createFakeStack() {
  const matrix = readRoleMatrix();
  const grants = {
    authenticated: readGrants({ role: "authenticated" }),
    anon: readGrants({ role: "anon" }),
  };
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const kid = randomUUID();
  const jwk = {
    ...publicKey.export({ format: "jwk" }),
    kid,
    alg: "ES256",
    use: "sig",
    key_ops: ["verify"],
  };

  let staffLinks = null; // likewise
  let systemWrites = null; // likewise
  let clientEdit = null; // likewise
  let contractEdit = null; // likewise
  let clientReports = null; // likewise
  let brochurePublish = null; // likewise
  let markets = null; // set below, with it
  let prices = null; // set below, with it
  let carSettings = null; // likewise
  let recycleBin = null; // set below, with it
  let staffNames = null; // likewise
  let newLeads = null; // set below, once the grants' helpers exist

  let olderLeads = null; // set below, once the grants' helpers exist
  let notifications = null; // likewise
  const state = {
    url: "",
    flagOn: true,
    overviewOn: false, // admin_overview (A6), off by default as on the live project
    overviewV2On: false, // admin_overview_v2, the new one in its place: off, as it ships
    ngenOn: false, // admin_ngen_analytics (A19b), off by default as on the live project
    ngen: "normal", // what its read answers: normal, empty, busy (much didn't finish), down, slow, none (null) or missing
    analyticsOn: false, // admin_analytics (A19b), off by default as on the live project
    carsOn: false, // admin_cars (A12), off by default as on the live project
    cars: "normal", // what its reads answer: normal, empty, down, slow, or missing (no such function)
    distributionOn: false, // admin_distribution (A17), off by default as on the live project
    distributionEditOn: false, // admin_distribution_edit, off as on the live project
    websites: "on", // how the configurator server answers a changed website (live-facts.mjs, changeWebsites)
    protectionOn: false, // admin_protection (A19), likewise
    live: "normal", // today's configurator server: normal, empty, down, slow, starting, or not-enforced
    brochuresOn: false, // admin_brochures, off as on the live project
    brochuresV2: false, // admin_brochures_v2, off as on the live project
    brochurePublishOn: false, // admin_brochure_publish: each brochure's own page, off as it ships
    brochurePages: "normal", // what its reads and writes answer: normal, missing or down
    brochures: "normal", // what admin_brochures answers: normal, empty, down, missing or slow
    notificationsOn: false, // admin_role_notifications, off as on the live project
    notifications: "normal", // what the bell's own read answers: normal, empty, down or missing
    topBarOn: false, // admin_top_bar: the search and the bell, off as on the live project
    staffLinks: "normal", // what its functions answer: normal, missing or down
    linksOn: false, // admin_links, off as on the live project
    clientsEditOn: false, // admin_clients_edit: the Clients page's forms, off as it ships
    clientEdit: "normal", // what their functions answer: normal, missing or down
    contractsEditOn: false, // admin_contracts_edit: the forms for a client's contract, off as it ships
    contractEdit: "normal", // what their functions answer: normal, missing or down
    reportsOn: false, // admin_client_reports: the clients' monthly report, off as it ships
    reports: "normal", // what its functions answer: normal, missing or down
    systemOn: false, // admin_system (A7b), off as on the live project
    systemEditOn: false, // admin_system_edit: its forms, off as it ships
    system: "normal", // what its own four reads answer: normal, empty, down, missing, slow or many
    financeEditOn: false, // admin_finance_edit, off as on the live project
    financeUsdOn: false, // admin_finance_usd: totals in dollars and profit by client, off as it ships
    invoicesEditOn: false, // admin_invoices_edit, off as on the live project
    financeOn: false, // admin_finance (A22), off by default as on the live project
    viewReads: "normal", // the reads of 20261231210000_view_reads.sql: normal, empty, down or missing
    finance: "normal", // what its reads answer: normal, empty, down, missing, slow, no-exceptions or no-rates
    ourPagesOn: false, // admin_our_pages: that tab as all our own pages
    pageVisitsOn: false, // admin_page_visits, its second tab's own flag, off as on the live project
    pageVisits: "normal", // what PostHog's query API answers: normal, empty or down
    carMarketsOn: false, // admin_car_markets (A12, editing), off by default as on the live project
    carPricesOn: false, // admin_car_prices (A12, editing), off by default as on the live project
    carPrices: "normal", // what its functions answer: normal, missing, refused or down
    setupEditOn: false, // admin_setup_edit (A12), off by default as on the live project
    carSettings: "on", // how the configurator server answers for a car's settings (car-settings.mjs, server)
    profileOn: false, // admin_profile (A7b), off by default as on the live project
    staffNames: "normal", // what its functions answer: normal, missing or down
    suggestedName: null, // the current admin's name for somebody without one
    markets: "normal", // what its functions answer: normal, missing or down
    recycleBinOn: false, // admin_recycle_bin (D8), off as on the live project
    recycleBin: "normal", // what its functions answer: normal or down
    carPicturesOn: false, // admin_car_pictures (A12), off by default as on the live project
    carFrames: "normal", // the configurator server's one-frame address: normal, busy, down or broken
    pictures: new Map(), // the private bucket
    picturesMade: 0,
    clientsOn: false, // admin_clients (A16), off by default as on the live project
    clients: "normal", // what its reads answer: normal, empty, down, slow, missing or plans-down
    lateReads: "missing", // names, requests and speed: missing (a database without them), normal or down
    carReads: "missing", // each car's market and days: missing, normal or down
    analytics: "normal", // what its reads answer: normal, empty, down, slow or hours-down
    sections: "normal", // the same for its two lists; "missing": the database has no such function
    plansOn: false, // admin_plans (A20), off by default as on the live project
    plans: "normal", // what its two reads answer: normal, empty, down, slow or missing
    olderLeadsOn: false, // admin_older_leads (A9), off by default as on the live project
    olderLead: "normal", // one older request and its changes: normal or missing
    leadsFlagOn: false, // the Leads page's own flag (A9), off by default as on the live project
    legacyLeads: "ok", // the older leads read: "ok", "empty", "down" (500), "unmasked" (a broken mask), or "cars" (of FIGURE_CARS)
    changesOn: false, // the audit trail's own flag, admin_changes: off, as it ships
    newLeads: "ok", // the new leads' functions: "ok", "empty", "down", "unmasked", or "missing"
    adminMutate: "ok", // the admin-mutate function: "ok", "missing" (not deployed) or "drop"
    usersOn: false, // the Users page's own flag, admin_users: off, as it ships
    staffAdmin: "ok", // how the staff-admin function answers (staff-admin.mjs, serve)
    staffReads: "ok", // the Staff page's two later reads (staff-admin.mjs, read)
    staffListDown: false, // only the staff list's read answers 500 (the guard's own row still reads)
    audit: [], // the ops.audit_log rows staff-admin's RPCs write
    functionLog: [], // staff-admin's own log lines
    restDown: false, // the two database reads answer 500, for the guard's failure path
    marketsDown: false, // only the markets read answers 500, for the market action's refusal
    hang: false, // Auth and the database never answer, for the timeouts
    held: [], // responses held open while hang is on
    accounts: new Map(), // id -> account
    byEmail: new Map(),
    factors: new Map(), // factorId -> { id, userId, secret, status, friendly_name }
    sessions: new Map(), // sessionId -> { userId, aal, amr }
    refresh: new Map(), // refresh token -> sessionId
    codes: new Map(), // PKCE auth code -> { userId, challenge, method, amr }
    links: new Map(), // email token -> { userId, type, redirectTo, challenge, method, expired, used }
    mailbox: [], // { email, type, link }
    challenges: new Map(), // challengeId -> factorId
    failures: new Map(), // key -> count
    log: [], // { method, path } for requests the tests may assert on
  };

  function release() {
    for (const res of state.held.splice(0)) res.destroy();
  }

  function reset() {
    state.flagOn = true;
    state.overviewOn = false;
    state.overviewV2On = false;
    state.ngenOn = false;
    state.ngen = "normal";
    state.analyticsOn = false;
    state.clientsOn = false;
    state.clients = "normal";
    state.analytics = "normal";
    state.carsOn = false;
    state.carPicturesOn = false;
    state.carMarketsOn = false;
    state.markets = "normal";
    state.profileOn = false;
    state.staffNames = "normal";
    state.suggestedName = null;
    markets?.reset();
    state.carPricesOn = false;
    state.carPrices = "normal";
    prices?.reset();
    state.setupEditOn = false;
    state.carSettings = "on";
    carSettings?.reset();
    state.recycleBinOn = false;
    state.recycleBin = "normal";
    recycleBin?.reset();
    state.carFrames = "normal";
    state.pictures.clear();
    state.cars = "normal";
    state.distributionOn = false;
    state.protectionOn = false;
    state.live = "normal";
    state.lateReads = "missing";
    state.carReads = "missing";
    state.viewReads = "normal";
    state.brochuresOn = false;
    state.brochuresV2 = false;
    state.brochures = "normal";
    state.brochurePublishOn = false;
    state.brochurePages = "normal";
    brochurePublish?.reset();
    state.notificationsOn = false;
    state.notifications = "normal";
    notifications?.reset();
    state.topBarOn = false;
    state.systemOn = false;
    state.systemEditOn = false;
    systemWrites?.reset();
    state.clientsEditOn = false;
    state.clientEdit = "normal";
    clientEdit?.reset();
    state.contractsEditOn = false;
    state.contractEdit = "normal";
    state.reportsOn = false;
    state.reports = "normal";
    clientReports?.reset();
    state.linksOn = false;
    state.staffLinks = "normal";
    staffLinks?.reset();
    state.system = "normal";
    state.financeEditOn = false;
    state.financeUsdOn = false;
    state.invoicesEditOn = false;
    resetFinance();
    resetWebsites();
    state.distributionEditOn = false;
    state.websites = "on";
    state.financeOn = false;
    state.finance = "normal";
    state.pageVisitsOn = false;
    state.ourPagesOn = false;
    state.pageVisits = "normal";
    state.sections = "normal";
    state.plansOn = false;
    state.plans = "normal";
    state.olderLeadsOn = false;
    state.olderLead = "normal";
    olderLeads?.reset();
    state.leadsFlagOn = false;
    state.legacyLeads = "ok";
    state.changesOn = false;
    state.newLeads = "ok";
    state.adminMutate = "ok";
    newLeads?.reset();
    state.usersOn = false;
    state.staffAdmin = "ok";
    state.staffReads = "ok";
    state.staffListDown = false;
    state.audit.length = 0;
    state.functionLog.length = 0;
    state.restDown = false;
    state.marketsDown = false;
    state.hang = false;
    release();
    for (const map of [
      state.accounts,
      state.byEmail,
      state.factors,
      state.sessions,
      state.refresh,
      state.codes,
      state.links,
      state.challenges,
      state.failures,
    ])
      map.clear();
    state.mailbox.length = 0;
    state.log.length = 0;
    for (const a of fixtureAccounts()) {
      const account = {
        ...a,
        profile: a.profile ? { ...a.profile } : null,
        created_at: new Date().toISOString(),
      };
      state.accounts.set(a.id, account);
      state.byEmail.set(a.email, account);
      if (a.totp) {
        const id = randomUUID();
        state.factors.set(id, {
          id,
          userId: a.id,
          secret: a.totp,
          status: "verified",
          friendly_name: "Authenticator",
        });
      }
    }
  }
  reset();

  // ---------------------------------------------------------------- tokens
  function signJwt(claims) {
    const header = b64url(JSON.stringify({ alg: "ES256", typ: "JWT", kid }));
    const payload = b64url(JSON.stringify(claims));
    const signature = sign("sha256", Buffer.from(`${header}.${payload}`), {
      key: privateKey,
      dsaEncoding: "ieee-p1363",
    });
    return `${header}.${payload}.${b64url(signature)}`;
  }

  /**
   * Any claims, for tests of the guard's refusals (aal1, a missing aal, empty claims). The role is
   * authenticated, as Supabase Auth always sets it, unless the claims say otherwise ({ role:
   * undefined } leaves it out, and PostgREST then reads as anon).
   */
  function mintToken(claims, ttl = 3600) {
    return signJwt({ iat: now(), exp: now() + ttl, role: "authenticated", ...claims });
  }

  function readJwt(authorization) {
    const token = /^Bearer (.+)$/.exec(authorization ?? "")?.[1];
    if (!token) return null;
    const [h, p, s] = token.split(".");
    if (!h || !p || !s) return null;
    const ok = verify(
      "sha256",
      Buffer.from(`${h}.${p}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(s, "base64url"),
    );
    if (!ok) return null;
    const claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    if (typeof claims.exp !== "number" || claims.exp < now()) return null;
    return claims;
  }

  function userJson(account) {
    return {
      id: account.id,
      aud: "authenticated",
      role: "authenticated",
      email: account.email,
      email_confirmed_at: account.created_at,
      phone: "",
      app_metadata: {
        provider: account.google ? "google" : "email",
        providers: [account.google ? "google" : "email"],
      },
      user_metadata: {},
      identities: [],
      created_at: account.created_at,
      updated_at: account.created_at,
      is_anonymous: false,
      factors: [...state.factors.values()]
        .filter((f) => f.userId === account.id)
        .map((f) => ({
          id: f.id,
          friendly_name: f.friendly_name,
          factor_type: "totp",
          status: f.status,
          created_at: account.created_at,
          updated_at: account.created_at,
        })),
    };
  }

  function issueSession(account, aal, amr, sessionId = randomUUID()) {
    state.sessions.set(sessionId, { userId: account.id, aal, amr });
    const refresh_token = b64url(randomBytes(24));
    state.refresh.set(refresh_token, sessionId);
    const expires_in = 3600;
    const access_token = signJwt({
      aud: "authenticated",
      exp: now() + expires_in,
      iat: now(),
      iss: `${state.url}/auth/v1`,
      sub: account.id,
      email: account.email,
      phone: "",
      app_metadata: { provider: account.google ? "google" : "email" },
      user_metadata: {},
      role: "authenticated",
      aal,
      amr: amr.map((method) => ({ method, timestamp: now() })),
      session_id: sessionId,
      is_anonymous: false,
    });
    return {
      access_token,
      token_type: "bearer",
      expires_in,
      expires_at: now() + expires_in,
      refresh_token,
      user: userJson(account),
    };
  }

  // ---------------------------------------------------------------- the database's rules (A2)
  function staffRole(claims) {
    const profile = state.accounts.get(claims?.sub)?.profile;
    if (!profile || profile.active !== true || !profile.platform_role) return null;
    return claims.aal === "aal2" ? profile.platform_role : null;
  }

  // ---------------------------------------------------------------- the grants (by name, as live)
  // PostgREST runs a request as the JWT's role (anon without one). Postgres then refuses a column
  // that role holds no SELECT on, whether selected, filtered on or ordered by.
  const roleOf = (claims) => (claims?.role === "authenticated" ? "authenticated" : "anon");
  const insufficient = (claims, message) => ({
    status: roleOf(claims) === "authenticated" ? 403 : 401,
    body: { code: "42501", details: null, hint: null, message },
  });
  const QUERY_PARAMS = new Set(["select", "limit", "offset", "order"]);
  const selectColumn = (item) =>
    (item.split("::")[0] ?? "").split(":").pop().split("->")[0].replace(/"/g, "").trim();

  /** The refusal for a read of `table` the JWT's role can't make, or null. */
  function refusedRead(table, url, claims) {
    const g = grants[roleOf(claims)];
    const columns = (url.searchParams.get("select") ?? "*")
      .split(",")
      .map(selectColumn)
      .filter(Boolean);
    for (const key of url.searchParams.keys()) if (!QUERY_PARAMS.has(key)) columns.push(key);
    for (const part of (url.searchParams.get("order") ?? "").split(",").filter(Boolean))
      columns.push(part.split(".")[0]);
    return columns.every((c) => g.canSelect(`public.${table}`, c))
      ? null
      : insufficient(claims, `permission denied for table ${table}`);
  }

  const staffAdmin = staffAdminFake({
    state,
    staffRole,
    matrix,
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });

  staffLinks = linksFake({
    state,
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
    roleOf: staffRole,
  });
  systemWrites = systemWritesFake({
    state,
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });
  carSettings = carSettingsFake({
    state,
    access: (claims, action, area = "catalogue") =>
      mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
    nameOf: (id) => state.accounts.get(id)?.displayName ?? "Fixture Person",
  });
  clientEdit = clientEditFake({
    state,
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });
  staffNames = staffNamesFake({
    state,
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });
  clientReports = clientReportsFake({
    state,
    raw: (id) => clientEdit.raw(id),
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
    roleOf: staffRole,
    secret: LIVE_SECRET,
  });
  brochurePublish = brochurePublishFake({
    state,
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
    roleOf: staffRole,
    secret: LIVE_SECRET,
    site: () => state.url,
  });
  contractEdit = contractEditFake({
    state,
    raw: (id) => clientEdit.raw(id),
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    owner: (claims) => staffRole(claims) === "superadmin",
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });
  markets = marketsFake({
    state,
    access: (claims, action) => mayAccess(matrix, staffRole(claims), "catalogue", action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });
  prices = pricesFake({
    state,
    role: (claims) => staffRole(claims),
    access: (claims, action) => mayAccess(matrix, staffRole(claims), "catalogue", action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });
  recycleBin = recycleBinFake({
    state,
    access: (claims, area, action) => mayAccess(matrix, staffRole(claims), area, action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });
  newLeads = newLeadsFake({
    state,
    access: (claims, action) => mayAccess(matrix, staffRole(claims), "leads", action),
    canExecute: (claims, fn) => grants[roleOf(claims)].canExecute(fn),
  });

  olderLeads = olderLeadsFake({
    state,
    access: (claims, action) => mayAccess(matrix, staffRole(claims), "leads", action),
  });
  notifications = notificationsFake({ state, role: (claims) => staffRole(claims) });

  // ---------------------------------------------------------------- http
  function send(res, status, body, headers = {}) {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(body === undefined ? "" : JSON.stringify(body));
  }
  const authError = (res, status, code, msg) =>
    send(res, status, { error_code: code, msg, code: status });
  function redirect(res, location) {
    res.writeHead(303, { location });
    res.end();
  }
  function withParams(base, params) {
    const u = new URL(base);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return u.toString();
  }
  function bump(key) {
    const n = (state.failures.get(key) ?? 0) + 1;
    state.failures.set(key, n);
    return n;
  }
  const s256 = (verifier) => createHash("sha256").update(verifier).digest("base64url");

  function makeLink(account, type, redirectTo, challenge, method) {
    const token = b64url(randomBytes(18));
    state.links.set(token, {
      userId: account.id,
      type,
      redirectTo,
      challenge,
      method,
      expired: false,
      used: false,
    });
    const link = withParams(`${state.url}/auth/v1/verify`, {
      token,
      type,
      redirect_to: redirectTo ?? "",
    });
    state.mailbox.push({ email: account.email, type, link });
  }

  async function body(req) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const text = Buffer.concat(chunks).toString("utf8");
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return {};
    }
  }

  async function handle(req, res) {
    const url = new URL(req.url, state.url);
    const p = url.pathname;
    const m = req.method;
    state.log.push({ method: m, path: p });
    if (m === "OPTIONS") return send(res, 204);

    // ---- Today's configurator server: what it is doing now (lib/live/read.ts)
    if (p === "/api/internal/distribution-and-protection" && m === "GET") {
      if (state.live === "slow") await new Promise((done) => setTimeout(done, 3000));
      const answer = answerLive(
        state.live,
        req.headers.authorization,
        url.searchParams.get("part"),
      );
      return send(res, answer.status, answer.body);
    }

    if (p === "/api/internal/site-lists" && m === "POST") {
      const answer = changeWebsites(state.websites, req.headers.authorization, await body(req));
      return answer ? send(res, answer.status, answer.body) : res.destroy();
    }

    // ---- The configurator server: a car's live settings, read and saved
    if (carSettings.isServerCall(p) && m === "POST") {
      const answer = carSettings.server(p, req.headers.authorization, await body(req));
      return answer ? send(res, answer.status, answer.body) : res.destroy();
    }
    if ((p === "/api/internal/invoice-send" || p === "/api/internal/money-run") && m === "POST") {
      if (req.headers.authorization !== `Bearer ${LIVE_SECRET}`)
        return send(res, 401, { error: "unauthorised" });
      const answer = answerMoneyServer(p, await body(req));
      return answer ? send(res, answer.status, answer.body) : res.destroy();
    }

    // ---- The configurator server: a brochure as it would go out, its draft, and publishing it
    if (brochurePublish.isServerCall(p) && m === "POST") {
      const answer = brochurePublish.server(p, req.headers.authorization, await body(req));
      return answer ? send(res, answer.status, answer.body) : res.destroy();
    }

    if (p === "/api/internal/report-send" && m === "POST") {
      const answer = clientReports.server(req.headers.authorization, await body(req));
      return answer ? send(res, answer.status, answer.body) : res.destroy();
    }

    // ---- PostHog (posthog-node: POST /flags/?v=2)
    if (p === "/flags/" && m === "POST") {
      const b = await body(req);
      return send(res, 200, {
        featureFlags: {
          admin_portal: state.flagOn && b.distinct_id === "admin-portal",
          admin_role_notifications: state.notificationsOn && b.distinct_id === "admin-portal",
          admin_top_bar: state.topBarOn && b.distinct_id === "admin-portal",
          admin_links: state.linksOn && b.distinct_id === "admin-portal",
          admin_system: state.systemOn && b.distinct_id === "admin-portal",
          admin_system_edit: state.systemEditOn && b.distinct_id === "admin-portal",
          admin_brochures_v2: state.brochuresV2 && b.distinct_id === "admin-portal",
          admin_brochures: state.brochuresOn && b.distinct_id === "admin-portal",
          admin_brochure_publish: state.brochurePublishOn && b.distinct_id === "admin-portal",
          admin_finance_edit: state.financeEditOn && b.distinct_id === "admin-portal",
          admin_finance_usd: state.financeUsdOn && b.distinct_id === "admin-portal",
          admin_invoices_edit: state.invoicesEditOn && b.distinct_id === "admin-portal",
          admin_finance: state.financeOn && b.distinct_id === "admin-portal",
          admin_our_pages: state.ourPagesOn && b.distinct_id === "admin-portal",
          admin_page_visits: state.pageVisitsOn && b.distinct_id === "admin-portal",
          admin_setup_edit: state.setupEditOn && b.distinct_id === "admin-portal",
          admin_recycle_bin: state.recycleBinOn && b.distinct_id === "admin-portal",
          admin_profile: state.profileOn && b.distinct_id === "admin-portal",
          admin_car_markets: state.carMarketsOn && b.distinct_id === "admin-portal",
          admin_car_prices: state.carPricesOn && b.distinct_id === "admin-portal",
          admin_car_pictures: state.carPicturesOn && b.distinct_id === "admin-portal",
          admin_cars: state.carsOn && b.distinct_id === "admin-portal",
          admin_distribution: state.distributionOn && b.distinct_id === "admin-portal",
          admin_distribution_edit: state.distributionEditOn && b.distinct_id === "admin-portal",
          admin_protection: state.protectionOn && b.distinct_id === "admin-portal",
          admin_contracts_edit: state.contractsEditOn && b.distinct_id === "admin-portal",
          admin_clients_edit: state.clientsEditOn && b.distinct_id === "admin-portal",
          admin_client_reports: state.reportsOn && b.distinct_id === "admin-portal",
          admin_clients: state.clientsOn && b.distinct_id === "admin-portal",
          admin_ngen_analytics: state.ngenOn && b.distinct_id === "admin-portal",
          admin_analytics: state.analyticsOn && b.distinct_id === "admin-portal",
          admin_overview: state.overviewOn && b.distinct_id === "admin-portal",
          admin_overview_v2: state.overviewV2On && b.distinct_id === "admin-portal",
          admin_plans: state.plansOn && b.distinct_id === "admin-portal",
          admin_older_leads: state.olderLeadsOn && b.distinct_id === "admin-portal",
          admin_leads: state.leadsFlagOn && b.distinct_id === "admin-portal",
          admin_changes: state.changesOn && b.distinct_id === "admin-portal",
          admin_users: state.usersOn && b.distinct_id === "admin-portal",
        },
        featureFlagPayloads: {},
      });
    }

    // ---- PostHog's query API (the Analytics page's second tab)
    if (p.startsWith("/api/projects/") && m === "POST") {
      const answer = answerQuery(state.pageVisits, {
        path: p,
        authorization: req.headers.authorization,
        body: await body(req),
      });
      return send(res, answer.status, answer.body);
    }

    // ---- the brochure site's open list
    if (p === "/data/brochures/open-list.json" && m === "GET") return send(res, 200, OPEN_LIST);

    // ---- control
    if (p.startsWith("/__control/")) {
      const b = m === "POST" ? await body(req) : {};
      if (p === "/__control/reset") return (reset(), send(res, 200, { ok: true }));
      if (p === "/__control/flag")
        return ((state.flagOn = Boolean(b.enabled)), send(res, 200, { flag: state.flagOn }));
      if (p === "/__control/setup-edit") {
        if ("enabled" in b) state.setupEditOn = Boolean(b.enabled);
        if ("mode" in b) state.carSettings = b.mode;
        if (b.change) carSettings.change(b.change.car, b.change.ui);
        return send(res, 200, {
          setupEditOn: state.setupEditOn,
          live: b.car ? carSettings.live(b.car) : null,
        });
      }
      if (p === "/__control/recycle-bin") {
        if ("enabled" in b) state.recycleBinOn = Boolean(b.enabled);
        if ("mode" in b) state.recycleBin = b.mode;
        return send(res, 200, { recycleBinOn: state.recycleBinOn, mode: state.recycleBin });
      }
      if (p === "/__control/own-profile") {
        if ("enabled" in b) state.profileOn = Boolean(b.enabled);
        if ("mode" in b) state.staffNames = b.mode;
        if ("suggested" in b) state.suggestedName = b.suggested;
        return send(res, 200, { profileOn: state.profileOn });
      }
      if (p === "/__control/car-markets") {
        if ("enabled" in b) state.carMarketsOn = Boolean(b.enabled);
        if ("mode" in b) state.markets = b.mode;
        if (b.change) markets.change(b.change.model, b.change.market, b.change.configurator);
        return send(res, 200, { carMarketsOn: state.carMarketsOn, mode: state.markets });
      }
      if (p === "/__control/car-prices") {
        if ("enabled" in b) state.carPricesOn = Boolean(b.enabled);
        if ("mode" in b) state.carPrices = b.mode;
        if (b.change) prices.change(b.change.trim, b.change.market, b.change.amount);
        return send(res, 200, { carPricesOn: state.carPricesOn, mode: state.carPrices });
      }
      if (p === "/__control/links") {
        if ("enabled" in b) state.linksOn = Boolean(b.enabled);
        if ("mode" in b) state.staffLinks = b.mode;
        if (b.touch) staffLinks.touch(b.touch);
        if (b.checked) staffLinks.checked(b.checked);
        return send(res, 200, { linksOn: state.linksOn, links: staffLinks.list() });
      }
      if (p === "/__control/car-pictures") {
        if ("enabled" in b) state.carPicturesOn = Boolean(b.enabled);
        if ("frames" in b) state.carFrames = b.frames;
        return send(res, 200, { carPicturesOn: state.carPicturesOn, frames: state.carFrames });
      }
      if (p === "/__control/cars") {
        if ("enabled" in b) state.carsOn = Boolean(b.enabled);
        if ("mode" in b) state.cars = b.mode;
        return send(res, 200, { carsOn: state.carsOn, mode: state.cars });
      }
      if (p === "/__control/live") {
        if ("distribution" in b) state.distributionOn = Boolean(b.distribution);
        if ("protection" in b) state.protectionOn = Boolean(b.protection);
        if ("mode" in b) state.live = b.mode;
        if ("edit" in b) state.distributionEditOn = Boolean(b.edit);
        if ("websites" in b) state.websites = b.websites;
        // Somebody else's change, for the tests.
        if (b.other) changeWebsites("on", `Bearer ${LIVE_SECRET}`, b.other);
        return send(res, 200, { mode: state.live, changedBy: websitesChangedBy() });
      }
      if (p === "/__control/ngen") {
        if ("enabled" in b) state.ngenOn = Boolean(b.enabled);
        if ("mode" in b) state.ngen = b.mode;
        return send(res, 200, { ngenOn: state.ngenOn, mode: state.ngen });
      }
      if (p === "/__control/analytics") {
        if ("enabled" in b) state.analyticsOn = Boolean(b.enabled);
        if ("mode" in b) state.analytics = b.mode;
        if ("late" in b) state.lateReads = b.late;
        if ("cars" in b) state.carReads = b.cars;
        return send(res, 200, { analyticsOn: state.analyticsOn, mode: state.analytics });
      }
      if (p === "/__control/notifications") {
        if ("enabled" in b) state.notificationsOn = Boolean(b.enabled);
        if ("mode" in b) state.notifications = b.mode;
        return send(res, 200, { enabled: state.notificationsOn, mode: state.notifications });
      }
      if (p === "/__control/top-bar") {
        if ("enabled" in b) state.topBarOn = Boolean(b.enabled);
        return send(res, 200, { topBarOn: state.topBarOn });
      }
      if (p === "/__control/reports") {
        if ("enabled" in b) state.reportsOn = Boolean(b.enabled);
        if ("mode" in b) state.reports = b.mode;
        if ("server" in b) clientReports.setServer(b.server);
        if (b.touch) clientReports.touch(b.touch.client, b.touch.month);
        return send(res, 200, clientReports.emails());
      }
      if (p === "/__control/system") {
        if ("enabled" in b) state.systemOn = Boolean(b.enabled);
        if ("edit" in b) state.systemEditOn = Boolean(b.edit);
        if (b.touch) systemWrites.touch();
        if ("mode" in b) state.system = b.mode;
        return send(res, 200, { systemOn: state.systemOn, mode: state.system });
      }
      if (p === "/__control/brochures") {
        if ("enabled" in b) state.brochuresOn = Boolean(b.enabled);
        if ("v2" in b) state.brochuresV2 = Boolean(b.v2);
        if ("mode" in b) state.brochures = b.mode;
        if ("publish" in b) state.brochurePublishOn = Boolean(b.publish);
        if ("pages" in b) state.brochurePages = b.pages;
        if ("server" in b) brochurePublish.setServer(b.server);
        if (b.touch) brochurePublish.touch();
        return send(res, 200, { brochuresOn: state.brochuresOn, mode: state.brochures });
      }
      if (p === "/__control/view-reads") {
        if ("mode" in b) state.viewReads = b.mode;
        return send(res, 200, { mode: state.viewReads });
      }
      if (p === "/__control/finance") {
        if ("enabled" in b) state.financeOn = Boolean(b.enabled);
        if ("edit" in b) state.financeEditOn = Boolean(b.edit);
        if ("usd" in b) state.financeUsdOn = Boolean(b.usd);
        if ("invoices" in b) state.invoicesEditOn = Boolean(b.invoices);
        if (b.server) setMoneyServer(b.server);
        // Somebody else's change, for the tests.
        if (b.other) writeFinance(b.other.name, b.other.args, true);
        if ("mode" in b) state.finance = b.mode;
        return send(res, 200, { financeOn: state.financeOn, mode: state.finance });
      }
      if (p === "/__control/page-visits") {
        if ("enabled" in b) state.pageVisitsOn = Boolean(b.enabled);
        if ("ours" in b) state.ourPagesOn = Boolean(b.ours);
        if ("mode" in b) state.pageVisits = b.mode;
        return send(res, 200, { pageVisitsOn: state.pageVisitsOn, mode: state.pageVisits });
      }
      if (p === "/__control/clients") {
        if ("enabled" in b) state.clientsOn = Boolean(b.enabled);
        if ("mode" in b) state.clients = b.mode;
        if ("edit" in b) state.clientsEditOn = Boolean(b.edit);
        if ("editMode" in b) state.clientEdit = b.editMode;
        if (b.touch) clientEdit.touch();
        if ("contracts" in b) state.contractsEditOn = Boolean(b.contracts);
        if ("contractMode" in b) state.contractEdit = b.contractMode;
        if (b.touchContract) contractEdit.touch(b.touchContract);
        if (b.fresh) clientEdit.reset();
        return send(res, 200, { clientsOn: state.clientsOn, mode: state.clients });
      }
      if (p === "/__control/overview") {
        if ("enabled" in b) state.overviewOn = Boolean(b.enabled);
        if ("v2" in b) state.overviewV2On = Boolean(b.v2);
        if ("sections" in b) state.sections = b.sections;
        return send(res, 200, {
          overviewOn: state.overviewOn,
          overviewV2On: state.overviewV2On,
          sections: state.sections,
        });
      }
      if (p === "/__control/plans") {
        if ("enabled" in b) state.plansOn = Boolean(b.enabled);
        if ("mode" in b) state.plans = b.mode;
        return send(res, 200, { plansOn: state.plansOn, mode: state.plans });
      }
      if (p === "/__control/leads-flag")
        return (
          (state.leadsFlagOn = Boolean(b.enabled)),
          send(res, 200, { leadsFlag: state.leadsFlagOn })
        );
      if (p === "/__control/older-lead") {
        if ("enabled" in b) state.olderLeadsOn = Boolean(b.enabled);
        if ("mode" in b) state.olderLead = b.mode;
        if (b.change) olderLeads.change(b.change.id, b.change.status);
        return send(res, 200, { enabled: state.olderLeadsOn, mode: state.olderLead });
      }
      if (p === "/__control/legacy-leads")
        return ((state.legacyLeads = b.mode), send(res, 200, { mode: state.legacyLeads }));
      if (p === "/__control/changes-flag")
        return (
          (state.changesOn = Boolean(b.enabled)),
          send(res, 200, { changesOn: state.changesOn })
        );
      if (p === "/__control/new-leads")
        return ((state.newLeads = b.mode), send(res, 200, { mode: state.newLeads }));
      if (p === "/__control/admin-mutate")
        return ((state.adminMutate = b.mode), send(res, 200, { mode: state.adminMutate }));
      if (p === "/__control/users-flag")
        return ((state.usersOn = Boolean(b.enabled)), send(res, 200, { usersOn: state.usersOn }));
      if (p === "/__control/staff-admin")
        return ((state.staffAdmin = b.mode), send(res, 200, { mode: state.staffAdmin }));
      if (p === "/__control/staff-reads")
        return ((state.staffReads = b.mode), send(res, 200, { mode: state.staffReads }));
      if (p === "/__control/staff-list-down")
        return (
          (state.staffListDown = Boolean(b.enabled)),
          send(res, 200, { staffListDown: state.staffListDown })
        );
      if (p === "/__control/audit") return send(res, 200, state.audit);
      if (p === "/__control/function-log") return send(res, 200, state.functionLog);
      if (p === "/__control/markets-down")
        return (
          (state.marketsDown = Boolean(b.enabled)),
          send(res, 200, { marketsDown: state.marketsDown })
        );
      if (p === "/__control/rest-down")
        return (
          (state.restDown = Boolean(b.enabled)),
          send(res, 200, { restDown: state.restDown })
        );
      if (p === "/__control/mailbox")
        return send(
          res,
          200,
          state.mailbox.filter((x) => x.email === url.searchParams.get("email")),
        );
      if (p === "/__control/expire-links") {
        for (const l of state.links.values()) l.expired = true;
        return send(res, 200, { ok: true });
      }
      if (p === "/__control/profile") {
        const account = state.byEmail.get(b.email);
        if (!account?.profile) return send(res, 404, { error: "no such profile" });
        Object.assign(account.profile, b.changes ?? {});
        return send(res, 200, account.profile);
      }
      if (p === "/__control/sessions") return send(res, 200, { count: state.sessions.size });
      // The requests made so far (method and path only), for tests that assert a call never happened.
      if (p === "/__control/log")
        return send(
          res,
          200,
          state.log.filter((r) => !r.path.startsWith("/__control/")),
        );
      if (p === "/__control/hang") {
        state.hang = Boolean(b.enabled);
        if (!state.hang) release();
        return send(res, 200, { hang: state.hang });
      }
      return send(res, 404, {});
    }

    // ---- a stack that never answers: the request is held until the caller gives up
    if (state.hang && (p.startsWith("/auth/v1/") || p.startsWith("/rest/v1/"))) {
      state.held.push(res);
      return;
    }

    // ---- Auth
    if (p === "/auth/v1/.well-known/jwks.json") return send(res, 200, { keys: [jwk] });

    if (p === "/auth/v1/token" && m === "POST") {
      const grant = url.searchParams.get("grant_type");
      const b = await body(req);
      if (grant === "password") {
        const key = `pw:${b.email}`;
        if ((state.failures.get(key) ?? 0) >= 5)
          return authError(res, 429, "over_request_rate_limit", "Request rate limit reached");
        const account = state.byEmail.get(b.email);
        if (!account || !account.password || account.password !== b.password) {
          bump(key);
          return authError(res, 400, "invalid_credentials", "Invalid login credentials");
        }
        return send(res, 200, issueSession(account, "aal1", ["password"]));
      }
      if (grant === "refresh_token") {
        const sessionId = state.refresh.get(b.refresh_token);
        const session = sessionId && state.sessions.get(sessionId);
        if (!session)
          return authError(res, 400, "refresh_token_not_found", "Invalid Refresh Token");
        state.refresh.delete(b.refresh_token);
        return send(
          res,
          200,
          issueSession(state.accounts.get(session.userId), session.aal, session.amr, sessionId),
        );
      }
      if (grant === "pkce") {
        const entry = state.codes.get(b.auth_code);
        state.codes.delete(b.auth_code);
        if (!entry)
          return authError(
            res,
            404,
            "flow_state_not_found",
            "invalid flow state, no valid flow state found",
          );
        const expected = entry.method === "plain" ? b.code_verifier : s256(b.code_verifier ?? "");
        if (!b.code_verifier || expected !== entry.challenge)
          return authError(
            res,
            400,
            "bad_code_verifier",
            "code challenge does not match previously saved code verifier",
          );
        return send(res, 200, issueSession(state.accounts.get(entry.userId), "aal1", entry.amr));
      }
      return authError(res, 400, "unsupported_grant_type", "unsupported grant type");
    }

    if (p === "/auth/v1/otp" && m === "POST") {
      const b = await body(req);
      const account = state.byEmail.get(b.email);
      if (!account) return authError(res, 422, "otp_disabled", "Signups not allowed for otp");
      if (bump(`otp:${b.email}`) > 5)
        return authError(res, 429, "over_email_send_rate_limit", "email rate limit exceeded");
      makeLink(
        account,
        "magiclink",
        url.searchParams.get("redirect_to"),
        b.code_challenge,
        b.code_challenge_method,
      );
      return send(res, 200, {});
    }

    if (p === "/auth/v1/recover" && m === "POST") {
      const b = await body(req);
      const account = state.byEmail.get(b.email);
      if (account)
        makeLink(
          account,
          "recovery",
          url.searchParams.get("redirect_to"),
          b.code_challenge,
          b.code_challenge_method,
        );
      return send(res, 200, {});
    }

    if (p === "/auth/v1/verify" && m === "GET") {
      const link = state.links.get(url.searchParams.get("token") ?? "");
      const redirectTo = url.searchParams.get("redirect_to") || state.url;
      if (link?.type === "invite" && (link.expired || link.used))
        return redirect(res, `${redirectTo}#error=access_denied&error_code=otp_expired&sb=`);
      if (!link || link.expired || link.used) {
        return redirect(
          res,
          withParams(redirectTo, {
            error: "access_denied",
            error_code: "otp_expired",
            error_description: "Email link is invalid or has expired",
          }),
        );
      }
      link.used = true;
      if (link.type === "invite") {
        // No PKCE for an invite: Auth confirms the account, signs it in (so last_sign_in_at is set and
        // it is pending no more) and puts the session in the fragment (its verify.go and
        // tokens/service.go, AsRedirectURL).
        const account = state.accounts.get(link.userId);
        account.pending = false;
        const { access_token, refresh_token } = issueSession(account, "aal1", ["otp"]);
        const session = new URLSearchParams({
          access_token,
          refresh_token,
          type: "invite",
          sb: "",
        });
        return redirect(res, `${link.redirectTo}#${session}`);
      }
      const code = randomUUID();
      state.codes.set(code, {
        userId: link.userId,
        challenge: link.challenge,
        method: link.method,
        amr: [link.type === "recovery" ? "recovery" : "otp"],
      });
      return redirect(res, withParams(link.redirectTo ?? redirectTo, { code }));
    }

    if (p === "/auth/v1/authorize" && m === "GET") {
      // Google, simulated: the fixture Google account chooses itself at once.
      const account = [...state.accounts.values()].find((a) => a.google);
      const code = randomUUID();
      state.codes.set(code, {
        userId: account.id,
        challenge: url.searchParams.get("code_challenge"),
        method: url.searchParams.get("code_challenge_method"),
        amr: ["oauth"],
      });
      return redirect(res, withParams(url.searchParams.get("redirect_to") ?? state.url, { code }));
    }

    const claims = readJwt(req.headers.authorization);
    // The Plans page's and the price book's reads (A15's functions), while its flag is on: the area
    // first, then the answer for that role.
    const plansRead = {
      admin_plans: ["plans", adminPlans],
      admin_price_book: ["prices", adminPriceBook],
    }[p.replace("/rest/v1/rpc/", "")];
    if (m === "POST" && state.plansOn && plansRead) {
      const [role, [area, answer]] = [claims && staffRole(claims), plansRead];
      const refuse = (status, code) =>
        send(res, status, { code, message: "refused", details: null, hint: null });
      if (state.plans === "missing") return refuse(404, "PGRST202");
      const allowed = grants[roleOf(claims)].canExecute(`public.${p.slice(13)}`);
      if (!allowed || !role || !mayAccess(matrix, role, area, "r")) return refuse(403, "42501");
      if (state.plans === "slow") await new Promise((done) => setTimeout(done, 1500));
      if (state.plans === "down") return refuse(500, "XX000");
      return send(res, 200, answer(role, state.plans === "empty"));
    }

    // ---- staff-admin (A7a): the function itself, and the Auth admin calls only it makes
    const functions = {
      "staff-admin": staffAdmin,
      "admin-mutate": newLeads,
      "client-people": clientEdit,
    };
    if (p.startsWith("/functions/v1/") && Object.hasOwn(functions, p.slice(14))) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const answer = await functions[p.slice(14)].serve(
        new Request(url, {
          method: m,
          headers: Object.entries(req.headers).filter(([, v]) => typeof v === "string"),
          body: m === "GET" ? undefined : Buffer.concat(chunks),
        }),
      );
      if (!answer) return res.destroy();
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      return res.end(await answer.text());
    }
    if (p === "/auth/v1/invite" || p.startsWith("/auth/v1/admin/")) {
      const answer = staffAdmin.auth(
        m,
        p,
        req.headers.apikey,
        m === "POST" ? await body(req) : {},
        (account) => makeLink(account, "invite", url.searchParams.get("redirect_to")),
      );
      if (answer) return send(res, answer.status, answer.body);
    }

    if (p === "/auth/v1/user") {
      const account =
        claims && state.sessions.has(claims.session_id) ? state.accounts.get(claims.sub) : null;
      if (!account) return authError(res, 403, "bad_jwt", "invalid JWT");
      if (m === "GET") return send(res, 200, userJson(account));
      if (m === "PUT") {
        const b = await body(req);
        const hasFactor = [...state.factors.values()].some(
          (f) => f.userId === account.id && f.status === "verified",
        );
        if (hasFactor && claims.aal !== "aal2")
          return authError(res, 403, "insufficient_aal", "AAL2 required");
        if (typeof b.password === "string") {
          if (b.password.length < 8)
            return send(res, 422, {
              error_code: "weak_password",
              msg: "Password is too weak",
              weak_password: { reasons: ["length"] },
            });
          if (b.password === account.password)
            return authError(
              res,
              422,
              "same_password",
              "New password should be different from the old password.",
            );
          account.password = b.password;
        }
        return send(res, 200, userJson(account));
      }
    }

    if (p === "/auth/v1/logout" && m === "POST") {
      if (claims) {
        state.sessions.delete(claims.session_id);
        for (const [token, sid] of state.refresh)
          if (sid === claims.session_id) state.refresh.delete(token);
      }
      return send(res, 204);
    }

    const factorPath = /^\/auth\/v1\/factors(?:\/([^/]+))?(?:\/(challenge|verify))?$/.exec(p);
    if (factorPath) {
      const account =
        claims && state.sessions.has(claims.session_id) ? state.accounts.get(claims.sub) : null;
      if (!account) return authError(res, 401, "bad_jwt", "invalid JWT");
      const [, factorId, action] = factorPath;
      const b = m === "POST" ? await body(req) : {};
      if (!factorId && m === "POST") {
        const taken = [...state.factors.values()].some(
          (f) => f.userId === account.id && f.friendly_name === b.friendly_name,
        );
        if (taken)
          return authError(
            res,
            422,
            "mfa_factor_name_conflict",
            "A factor with the friendly name already exists",
          );
        const id = randomUUID();
        const secret = randomSecret();
        state.factors.set(id, {
          id,
          userId: account.id,
          secret,
          status: "unverified",
          friendly_name: b.friendly_name,
        });
        const qr =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><rect x="2" y="2" width="6" height="6" fill="#000"/></svg>';
        return send(res, 200, {
          id,
          type: "totp",
          friendly_name: b.friendly_name,
          totp: {
            qr_code: qr,
            secret,
            uri: `otpauth://totp/${b.issuer}:${account.email}?secret=${secret}`,
          },
        });
      }
      const factor = state.factors.get(factorId);
      if (!factor || factor.userId !== account.id)
        return authError(res, 404, "mfa_factor_not_found", "Factor not found");
      if (m === "DELETE" && !action) {
        state.factors.delete(factorId);
        return send(res, 200, { id: factorId });
      }
      if (action === "challenge") {
        const id = randomUUID();
        state.challenges.set(id, factorId);
        return send(res, 200, { id, type: "totp", expires_at: now() + 300 });
      }
      if (action === "verify") {
        const key = `totp:${account.id}`;
        if ((state.failures.get(key) ?? 0) >= 5)
          return authError(res, 429, "over_request_rate_limit", "Request rate limit reached");
        if (state.challenges.get(b.challenge_id) !== factorId)
          return authError(res, 422, "mfa_challenge_expired", "Challenge not found");
        state.challenges.delete(b.challenge_id);
        if (!verifyTotp(factor.secret, String(b.code ?? ""))) {
          bump(key);
          return authError(res, 422, "mfa_verification_failed", "Invalid TOTP code entered");
        }
        factor.status = "verified";
        const session = state.sessions.get(claims.session_id);
        return send(
          res,
          200,
          issueSession(account, "aal2", [...(session?.amr ?? []), "totp"], claims.session_id),
        );
      }
    }

    // ---- PostgREST: the reads the admin makes, refused outside the grants (see the note at the top)
    if (state.restDown && p.startsWith("/rest/v1/"))
      return send(res, 500, {
        code: "XX000",
        message: "internal error",
        details: null,
        hint: null,
      });
    if (p === "/rest/v1/profiles" && m === "GET") {
      if (req.headers.authorization && !claims)
        return send(res, 401, {
          code: "PGRST301",
          message: "JWT expired",
          details: null,
          hint: null,
        });
      const refusal = refusedRead("profiles", url, claims);
      if (refusal) return send(res, refusal.status, refusal.body);
      // profiles_self_read: your own row; staff and bare profiles for a role that reads the staff
      // area. (Brand users' profiles, for the clients area, aren't used by the admin yet.)
      const readsStaff = mayAccess(matrix, staffRole(claims), "staff", "r");
      const id = url.searchParams.get("id")?.replace(/^eq\./, "");
      const ids = (id ?? "").replace(/^in\.\(|\)$/g, "").split(",");
      const staffOnly = url.searchParams.get("platform_role") === "not.is.null";
      if (staffOnly && state.staffListDown)
        return send(res, 500, {
          code: "XX000",
          message: "internal error",
          details: null,
          hint: null,
        });
      const rows = [...state.accounts.values()]
        .filter((a) => a.profile)
        .filter((a) => claims?.sub === a.id || (readsStaff && a.profile.brand_id === null))
        .filter((a) => id === undefined || ids.includes(a.id))
        .filter((a) => !staffOnly || a.profile.platform_role !== null)
        .map((a) => ({ id: a.id, ...a.profile }));
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      return send(
        res,
        200,
        rows.map((r) => (cols[0] === "*" ? r : Object.fromEntries(cols.map((c) => [c, r[c]])))),
      );
    }
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST") {
      const answer = staffAdmin.read(p.slice("/rest/v1/rpc/".length), claims);
      if (answer) return send(res, answer.status, answer.body);
    }
    if (p.startsWith("/rest/v1/rpc/staff_admin_") && m === "POST") {
      const answer = staffAdmin.rpc(p.slice("/rest/v1/rpc/".length), claims, await body(req));
      if (answer) return send(res, answer.status, answer.body);
    }
    if (p === "/rest/v1/rpc/staff_role_for" && m === "POST") {
      if (!claims)
        return send(res, 401, {
          code: "42501",
          message: "permission denied for function staff_role_for",
          details: null,
          hint: null,
        });
      if (!grants[roleOf(claims)].canExecute("public.staff_role_for")) {
        const refusal = insufficient(claims, "permission denied for function staff_role_for");
        return send(res, refusal.status, refusal.body);
      }
      const b = await body(req);
      const role = staffRole(claims);
      const allowed = role && mayAccess(matrix, role, b.p_area, b.p_access);
      return send(res, 200, allowed ? role : null);
    }
    // What the System page changes (A7b), through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && systemWrites.handles(p.slice(13))) {
      const answer = systemWrites.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // What the Clients page changes (A16), through admin-mutate and client-people, and what its forms read.
    if (p.startsWith("/rest/v1/rpc/") && m === "POST" && clientEdit.handles(p.slice(13))) {
      const answer = clientEdit.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // A client's monthly report (A17a), read directly and changed through admin-mutate, and by its private link.
    if (p.startsWith("/rest/v1/rpc/") && m === "POST" && clientReports.handles(p.slice(13))) {
      const answer = clientReports.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    if (p === "/rest/v1/rpc/client_report_by_link" && m === "POST") {
      const answer = clientReports.byLink(claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // A client's contract, charges, exceptions and top-ups (A15), through admin-mutate, and what its forms read.
    if (p.startsWith("/rest/v1/rpc/") && m === "POST" && contractEdit.handles(p.slice(13))) {
      const answer = contractEdit.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // The links we hand out, read directly and changed through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && staffLinks.handles(p.slice(13))) {
      const answer = staffLinks.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // The versions of a car's settings (A12), read directly and written through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && carSettings.handles(p.slice(13))) {
      const answer = carSettings.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // Deleting and restoring a car or a brand, through admin-mutate, and what is in the bin.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && recycleBin.handles(p.slice(13))) {
      const answer = recycleBin.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // A staff member's own name (A7b), read directly and set through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && staffNames.handles(p.slice(13))) {
      const answer = staffNames.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // A car's and a brand's markets (A12), read directly and changed through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && markets.handles(p.slice(13))) {
      const answer = markets.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // A car's prices and its Arabic name (A12), read directly and changed through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && prices.handles(p.slice(13))) {
      const answer = prices.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // The new leads (A9), read directly and through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && newLeads.handles(p.slice(13))) {
      const answer = newLeads.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && olderLeads.handles(p.slice(13))) {
      const granted = grants[roleOf(claims)].canExecute(`public.${p.slice(13)}`);
      const answer = olderLeads.rpc(p.slice(13), granted ? claims : null, await body(req));
      return send(res, answer.status, answer.body);
    }
    // Each role's notifications, read with the page and marked through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/admin_") && m === "POST" && notifications.handles(p.slice(13))) {
      const granted = grants[roleOf(claims)].canExecute(`public.${p.slice(13)}`);
      const answer = notifications.rpc(p.slice(13), granted ? claims : null, await body(req));
      return send(res, answer.status, answer.body);
    }
    // The cars' small pictures (A12): the private bucket, and the frame they are made from.
    if (isPictureCall(p)) {
      const role = claims && staffRole(claims);
      const may = (access) => Boolean(role) && mayAccess(matrix, role, "catalogue", access);
      const answer = await answerPictures({ req, path: p, state, may });
      res.writeHead(answer.status, { "content-type": answer.type });
      return res.end(answer.body);
    }

    // The brochures' read (A26): the Brochures page's and a car's.
    if (p === "/rest/v1/rpc/admin_brochures" && m === "POST") {
      const role = claims && staffRole(claims);
      const allowed =
        grants[roleOf(claims)].canExecute("public.admin_brochures") &&
        mayAccess(matrix, role, "brochures", "r");
      if (state.brochures === "slow") await new Promise((done) => setTimeout(done, 1500));
      const answer = answerBrochures(state.brochures, await body(req), Boolean(allowed));
      const rows = answer.status === 200 ? brochurePublish.rows(answer.body) : answer.body;
      return send(res, answer.status, rows);
    }
    // One brochure's page, read directly and changed through admin-mutate.
    if (p.startsWith("/rest/v1/rpc/") && m === "POST" && brochurePublish.handles(p.slice(13))) {
      const answer = brochurePublish.rpc(p.slice(13), claims, await body(req));
      return send(res, answer.status, answer.body);
    }
    // The System page's own reads (A7b).
    const systemRead = SYSTEM_READS.find((n) => p === `/rest/v1/rpc/${n}`);
    if (systemRead && m === "POST") {
      const role = claims && staffRole(claims);
      const reads = (area) => Boolean(role && mayAccess(matrix, role, area, "r"));
      const allowed = grants[roleOf(claims)].canExecute(`public.${systemRead}`) && reads("system");
      if (state.system === "slow") await new Promise((done) => setTimeout(done, 1500));
      const may = allowed ? { emails: reads("staff"), names: reads("clients") } : null;
      const answer = answerSystem(
        state.system,
        systemRead,
        await body(req),
        may,
        systemWrites.changed,
      );
      return send(res, answer.status, answer.body);
    }
    // What the pages show from 20261231210000_view_reads.sql.
    const viewRead = VIEW_READS.find((n) => p === `/rest/v1/rpc/${n}`);
    if (viewRead && m === "POST") {
      const role = claims && staffRole(claims);
      const granted = grants[roleOf(claims)].canExecute(`public.${viewRead}`);
      const answer = answerViewRead(state.viewReads, viewRead, await body(req), (area) =>
        Boolean(granted && role && mayAccess(matrix, role, area, "r")),
      );
      return send(res, answer.status, answer.body);
    }
    // The Cars pages' reads (A12).
    const catalogueRead = CATALOGUE_READS.find((n) => p === `/rest/v1/rpc/${n}`);
    if (catalogueRead && m === "POST") {
      const role = claims && staffRole(claims);
      const allowed =
        grants[roleOf(claims)].canExecute(`public.${catalogueRead}`) &&
        mayAccess(matrix, role, "catalogue", "r");
      if (state.cars === "slow") await new Promise((done) => setTimeout(done, 1500));
      const args = await body(req);
      const answer = recycleBin.without(
        catalogueRead,
        args,
        answerCatalogue(state.cars, catalogueRead, args, allowed ? role : null),
      );
      return send(res, answer.status, answer.body);
    }
    // Typed costs and exchange rates, through admin-mutate.
    const financeWrite = FINANCE_WRITES.find((n) => p === `/rest/v1/rpc/${n}`);
    if (financeWrite && m === "POST") {
      const role = claims && staffRole(claims);
      const allowed =
        grants[roleOf(claims)].canExecute(`public.${financeWrite}`) &&
        mayAccess(matrix, role, "finance", "w");
      const answer = writeFinance(financeWrite, await body(req), Boolean(allowed));
      return send(res, answer.status, answer.body);
    }
    // The Finance page's reads (A22): the finance area's roles, which are the money roles.
    const financeRead = FINANCE_READS.find((n) => p === `/rest/v1/rpc/${n}`);
    if (financeRead && m === "POST") {
      const role = claims && staffRole(claims);
      const allowed =
        grants[roleOf(claims)].canExecute(`public.${financeRead}`) &&
        mayAccess(matrix, role, "finance", financeRead === "admin_invoice_form" ? "w" : "r");
      if (state.finance === "slow") await new Promise((done) => setTimeout(done, 1500));
      const answer = answerFinance(state.finance, financeRead, await body(req), Boolean(allowed));
      return send(res, answer.status, answer.body);
    }
    // N-Gen's figures (A19b): the analytics area, then cost and names by what else the role may do.
    if (p === "/rest/v1/rpc/admin_ngen_analytics" && m === "POST") {
      const role = claims && staffRole(claims);
      const may = (area, access = "r") => Boolean(role) && mayAccess(matrix, role, area, access);
      const allowed =
        grants[roleOf(claims)].canExecute("public.admin_ngen_analytics") && may("analytics");
      if (state.ngen === "slow") await new Promise((done) => setTimeout(done, 1500));
      const answer = answerNgen(state.ngen, await body(req), {
        allowed,
        money: may("finance", "w"),
        names: may("clients"),
      });
      return send(res, answer.status, answer.body);
    }
    // The Clients page's reads (A15's functions): the area first, then the answer for that role.
    const commercial = {
      admin_clients: [
        "clients",
        (role) => (state.clients === "empty" ? [] : adminClients(role, clientEdit.now())),
      ],
      admin_client: ["clients", (role, args) => adminClient(role, args.p_org_id, clientEdit.now())],
      admin_plans: ["plans", (role) => adminPlans(role)],
    }[/^\/rest\/v1\/rpc\/(admin_\w+)$/.exec(p)?.[1] ?? ""];
    if (m === "POST" && commercial) {
      const [args, role] = [await body(req), claims && staffRole(claims)];
      const [area, answer] = commercial;
      const error = (status, code) =>
        send(res, status, { code, message: "refused", details: null, hint: null });
      if (state.clients === "missing") return error(404, "PGRST202");
      const allowed = grants[roleOf(claims)].canExecute(`public.${p.slice(13)}`);
      if (!allowed || !role || !mayAccess(matrix, role, area, "r")) return error(403, "42501");
      if (state.clients === "slow") await new Promise((done) => setTimeout(done, 1500));
      if (state.clients === "down" || (state.clients === "plans-down" && area === "plans"))
        return error(500, "XX000");
      const found = answer(role, args);
      if (state.carsOn && p.endsWith("/admin_clients"))
        found.find((o) => o.name === "Fixture Motors")?.brand_ids.push(...CLIENT_OF_CARS);
      return found ? send(res, 200, found) : error(404, "PT404");
    }
    // The Overview's (A6) and the Analytics page's (A19b) reads: role-checked functions, which check the area first (require_staff:
    // aal2, active, a role that may read it), then answer. The rows are fixtures.
    const name = /^\/rest\/v1\/rpc\/(admin_\w+)$/.exec(p)?.[1] ?? "";
    const isList = Object.hasOwn(SECTION_READS, name);
    const known = [SECTION_READS, OLDER_LEADS, ANALYTICS_READS];
    if (m === "POST" && known.some((reads) => Object.hasOwn(reads, name))) {
      const args = await body(req);
      const isAnalytics = Object.hasOwn(ANALYTICS_READS, name);
      const mode =
        CAR_READS.includes(name) && state.carReads !== "normal"
          ? state.carReads
          : LATE_READS.includes(name) && state.lateReads !== "normal"
            ? state.lateReads
            : isAnalytics
              ? state.analytics === "hours-down"
                ? name.endsWith("weekday_hour_opens")
                  ? "down"
                  : "normal"
                : state.analytics
              : isList
                ? state.sections
                : "normal";
      if (mode === "missing")
        return send(res, 404, {
          code: "PGRST202",
          message: "no such function",
          details: null,
          hint: null,
        });
      const role = claims && staffRole(claims);
      const { area, rows } = (isAnalytics ? ANALYTICS_READS : isList ? SECTION_READS : OLDER_LEADS)[
        name
      ];
      const reads = (a) => mayAccess(matrix, role, a, "r");
      if (!grants[roleOf(claims)].canExecute(`public.${name}`) || !role || !reads(area))
        return send(res, 403, { code: "42501", message: "not allowed", details: null, hint: null });
      if (name === "admin_legacy_leads") {
        if (state.legacyLeads === "down")
          return send(res, 500, { code: "XX000", message: "down", details: null, hint: null });
        const stored = state.legacyLeads === "empty" ? [] : olderLeads.rows();
        const answer = adminLegacyLeads(stored, args);
        if (state.legacyLeads === "unmasked" && answer.status === 200)
          answer.body.forEach((row, i) => (row.phone_masked = stored[i].phone));
        return send(res, answer.status, answer.body);
      }
      if (mode === "slow") await new Promise((done) => setTimeout(done, 1500));
      if (mode === "down")
        return send(res, 500, { code: "XX000", message: "down", details: null, hint: null });
      const answer = mode === "empty" ? [] : rows(args, role, reads);
      // With "figures", these reads are already about the cars the catalogue has.
      if (state.carsOn && !state.cars.startsWith("figures") && mode === "normal")
        answer.push(...(CARS_ELSEWHERE[name] ?? []));
      // PostgREST's own limit and offset, and its 1000-row cap.
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Math.min(1000, Number(url.searchParams.get("limit") ?? 1000));
      return send(res, 200, answer.slice(offset, offset + limit));
    }
    // The catalogue's markets, for the shell's market switcher (A3b). Only the policy the admin
    // relies on is modelled: brand_markets_staff_read, is_autoverse_staff(), which A2 rebuilt on
    // staff_role() (aal2, active, a staff role), gives staff every row, live or not. The other two
    // policies aren't: in the database brand_markets_public_read also gives any signed-in non-brand
    // user the live rows, and brand_markets_brand_read a brand user their own brand's. The admin
    // never reads markets for those people (its guard runs first), so here they get none.
    if (p === "/rest/v1/brand_markets" && m === "GET") {
      if (state.marketsDown)
        return send(res, 500, {
          code: "XX000",
          message: "internal error",
          details: null,
          hint: null,
        });
      if (req.headers.authorization && !claims)
        return send(res, 401, {
          code: "PGRST301",
          message: "JWT expired",
          details: null,
          hint: null,
        });
      const refusal = refusedRead("brand_markets", url, claims);
      if (refusal) return send(res, refusal.status, refusal.body);
      const rows = staffRole(claims) ? FIXTURE_BRAND_MARKETS : [];
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
      return send(
        res,
        200,
        rows.map((r) => (cols[0] === "*" ? r : Object.fromEntries(cols.map((c) => [c, r[c]])))),
      );
    }

    return send(res, 404, { error: "not in the fake", path: p });
  }

  const server = http.createServer((req, res) => {
    res.setHeader("access-control-allow-origin", req.headers.origin ?? "*");
    res.setHeader("access-control-allow-credentials", "true");
    res.setHeader(
      "access-control-allow-headers",
      "authorization, apikey, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer, x-retry-count",
    );
    res.setHeader("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    handle(req, res).catch((err) => send(res, 500, { error: String(err) }));
  });

  return {
    state,
    mintToken,
    /** Starts on the port (0: any free one) and resolves to the base URL. */
    listen(port = 0) {
      return new Promise((resolve) => {
        server.listen(port, "127.0.0.1", () => {
          state.url = `http://127.0.0.1:${server.address().port}`;
          resolve(state.url);
        });
      });
    },
    close: () => {
      release();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stack = createFakeStack();
  const url = await stack.listen(Number(process.argv[2] ?? 54399));
  console.log(`fake stack on ${url}`);
}
