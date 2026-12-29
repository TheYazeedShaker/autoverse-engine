import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { Logger } from "../shared/log.ts";
import { authAdmin } from "./auth-admin.ts";
import { SELF_ERROR, TIMEOUT_ERROR, handle, type StaffAdminDeps } from "./handler.ts";

const DB = "https://db.example.test";
const ANON = "anon-publishable-key";
const SERVICE = "service-role-fixture";
const ADMIN = "https://admin.example.test";
const REDIRECT = "https://admin.example.test/set-password";
const CALLER = "11111111-2222-3333-4444-555555555555";
const TARGET = "66666666-7777-8888-9999-000000000000";
const NEW_USER = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const TOTP_1 = "10000000-0000-0000-0000-000000000001";
const TOTP_2 = "10000000-0000-0000-0000-000000000002";
const PHONE_F = "20000000-0000-0000-0000-000000000003";
const EMAIL = "new.person@example.test";

const b64url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64").replace(/=+$/, "").replace(/\+/g, "-");
const jwtFor = (claims: Record<string, unknown>) =>
  `${b64url({ alg: "ES256", typ: "JWT" })}.${b64url(claims)}.signature`;
const USER_JWT = jwtFor({ sub: CALLER, role: "authenticated", aal: "aal2" });

interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown> | null;
}

type Answer = (call: Call) => Response | Promise<Response>;

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const pgError = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ code, message, details: "internal detail", hint: null }), {
    status,
  });

/** The database and Auth, answering by path; anything unexpected fails the test loudly. */
function backend(over: Partial<Record<string, Answer>> = {}): Answer {
  const routes: Record<string, Answer> = {
    "POST /rest/v1/rpc/staff_admin_caller": () => ok(CALLER),
    "POST /rest/v1/rpc/staff_admin_invite": (c) =>
      ok({ user_id: c.body?.p_user_id, role: c.body?.p_role, active: true }),
    "POST /rest/v1/rpc/staff_admin_apply": (c) => {
      const action = c.body?.p_action;
      if (action === "resend") return ok({ user_id: TARGET, action, email: EMAIL });
      if (action === "switch_off")
        return ok({ user_id: TARGET, action, role: "sales", active: false, sessions_revoked: 2 });
      if (action === "switch_on")
        return ok({ user_id: TARGET, action, role: "sales", active: true });
      if (action === "reset_totp") return ok({ user_id: TARGET, action, role: "sales" });
      if (action === "sign_out") return ok({ user_id: TARGET, action, sessions_revoked: 3 });
      return pgError(400, "22023", "bad action");
    },
    "POST /rest/v1/rpc/staff_admin_change_role": (c) =>
      ok({ user_id: TARGET, role: c.body?.p_role, previous_role: "sales", active: true, extra: 1 }),
    "POST /auth/v1/invite": () => ok({ id: NEW_USER, email: EMAIL }),
    [`GET /auth/v1/admin/users/${TARGET}/factors`]: () =>
      ok([
        { id: TOTP_1, factor_type: "totp", status: "verified" },
        { id: PHONE_F, factor_type: "phone", status: "verified" },
        { id: TOTP_2, factor_type: "totp", status: "unverified" },
      ]),
    [`DELETE /auth/v1/admin/users/${TARGET}/factors/${TOTP_1}`]: () => ok({ id: TOTP_1 }),
    [`DELETE /auth/v1/admin/users/${TARGET}/factors/${TOTP_2}`]: () => ok({ id: TOTP_2 }),
    ...over,
  } as Record<string, Answer>;
  return (call) => {
    const key = `${call.method} ${new URL(call.url).pathname}`;
    const route = routes[key];
    if (!route) throw new Error(`unexpected call: ${key}`);
    return route(call);
  };
}

function setup(answer: Answer = backend(), overrides: Partial<StaffAdminDeps> = {}) {
  const calls: Call[] = [];
  const lines: { level: string; event: string; fields: Record<string, unknown> }[] = [];
  const log: Logger = (level, event, fields = {}) => lines.push({ level, event, fields });
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
    };
    calls.push(call);
    return answer(call);
  });
  const f = fetchFn as unknown as typeof fetch;
  const authFactory = vi.fn(() => authAdmin({ supabaseUrl: DB, serviceKey: SERVICE, fetch: f }));
  const deps: StaffAdminDeps = {
    supabaseUrl: DB,
    anonKey: ANON,
    allowedOrigins: [ADMIN],
    inviteRedirect: REDIRECT,
    fetch: f,
    authAdmin: authFactory,
    log,
    newTraceId: () => "generated-trace-0001",
    ...overrides,
  };
  const serviceCalls = () => calls.filter((c) => c.headers.get("apikey") === SERVICE);
  const rpcCalls = () => calls.filter((c) => c.url.includes("/rest/v1/rpc/"));
  return { deps, calls, lines, authFactory, serviceCalls, rpcCalls };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://fn.example.test/staff-admin", {
    method: "POST",
    headers: {
      authorization: `Bearer ${USER_JWT}`,
      "content-type": "application/json",
      origin: ADMIN,
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const switchOff = { action: "switch_off", input: { user_id: TARGET } };
const changeRole = { action: "change_role", input: { user_id: TARGET, role: "finance" } };
const inviteBody = {
  action: "invite",
  input: { email: "  New.Person@Example.test ", role: "ops", display_name: "New Person" },
};

describe("the caller's token", () => {
  it("is required: 401 without one, and nothing is called", async () => {
    const t = setup();
    expect((await handle(post(switchOff, { authorization: "" }), t.deps)).status).toBe(401);
    expect((await handle(post(switchOff, { authorization: "Bearer x.y" }), t.deps)).status).toBe(
      401,
    );
    expect(t.calls).toHaveLength(0);
    expect(t.authFactory).not.toHaveBeenCalled();
  });

  it("must be a signed-in user's: a service-role or anon token is refused before any call", async () => {
    const t = setup();
    for (const role of ["service_role", "anon", undefined]) {
      const token = jwtFor({ sub: CALLER, role, aal: "aal2" });
      const res = await handle(post(switchOff, { authorization: `Bearer ${token}` }), t.deps);
      expect(res.status).toBe(401);
    }
    expect(t.calls).toHaveLength(0);
  });
});

describe("the superadmin gate", () => {
  it("runs first, under the caller's JWT with the publishable key", async () => {
    const t = setup();
    const res = await handle(post(switchOff), t.deps);
    expect(res.status).toBe(200);
    const first = t.calls[0]!;
    expect(first.url).toBe(`${DB}/rest/v1/rpc/staff_admin_caller`);
    expect(first.headers.get("authorization")).toBe(`Bearer ${USER_JWT}`);
    expect(first.headers.get("apikey")).toBe(ANON);
    expect(first.body).toEqual({});
  });

  // What the database answers for ops, HR, aal1, a switched-off superadmin, no profile, a brand
  // user (42501, each with its own sentence), and for a token PostgREST refuses (PGRST301/303).
  it.each([
    [
      "a non-superadmin",
      403,
      pgError(403, "42501", "not allowed: only an owner (superadmin) can manage staff accounts"),
    ],
    ["aal1", 403, pgError(403, "42501", "not allowed: two-step sign-in (aal2) is required")],
    [
      "a switched-off account",
      403,
      pgError(403, "42501", "not allowed: this account is switched off"),
    ],
    ["an invalid or expired token", 401, pgError(401, "PGRST301", "JWT expired")],
    ["a token PostgREST can't verify", 401, pgError(401, "PGRST303", "JWT invalid")],
  ])(
    "blocks everything for %s (%i), with zero service-role calls",
    async (_who, status, answer) => {
      for (const body of [
        switchOff,
        inviteBody,
        { action: "reset_totp", input: { user_id: TARGET } },
        { action: "resend", input: { user_id: TARGET } },
        changeRole,
        // An invalid request is refused by the gate too: a non-superadmin learns nothing more.
        { action: "nope", input: {} },
      ]) {
        const t = setup(backend({ "POST /rest/v1/rpc/staff_admin_caller": () => answer.clone() }));
        const res = await handle(post(body), t.deps);
        expect(res.status).toBe(status);
        expect(t.calls).toHaveLength(1);
        expect(t.serviceCalls()).toHaveLength(0);
        expect(t.authFactory).not.toHaveBeenCalled();
        const json = (await res.json()) as { error: string };
        expect(JSON.stringify(json)).not.toContain("internal detail");
      }
    },
  );

  it("refuses an answer that isn't a user id (500), and calls nothing else", async () => {
    const t = setup(backend({ "POST /rest/v1/rpc/staff_admin_caller": () => ok(null) }));
    expect((await handle(post(switchOff), t.deps)).status).toBe(500);
    expect(t.calls).toHaveLength(1);
    expect(t.authFactory).not.toHaveBeenCalled();
  });

  it("a database that doesn't answer in time or can't be reached: 504 / 502, nothing else", async () => {
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const t1 = setup(() => Promise.reject(timeout));
    expect((await handle(post(switchOff), t1.deps)).status).toBe(504);
    const t2 = setup(() => Promise.reject(new TypeError("network")));
    expect((await handle(post(switchOff), t2.deps)).status).toBe(502);
    expect(t1.authFactory).not.toHaveBeenCalled();
    expect(t2.authFactory).not.toHaveBeenCalled();
  });
});

describe("validation (after the gate)", () => {
  it("answers 400 with field messages and makes no other call", async () => {
    const t = setup();
    const res = await handle(post({ action: "switch_off", input: { user_id: "nope" } }), t.deps);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      fields: [{ path: "input.user_id", message: "user_id must be a UUID" }],
    });
    expect(t.calls).toHaveLength(1);
  });

  it("refuses a body that isn't a JSON object, or is too large, before any call", async () => {
    const t = setup();
    expect((await handle(post("[1]"), t.deps)).status).toBe(400);
    expect((await handle(post("{"), t.deps)).status).toBe(400);
    expect((await handle(post({ a: "x".repeat(20_000) }), t.deps)).status).toBe(413);
    expect(t.calls).toHaveLength(0);
  });
});

describe("yourself", () => {
  it.each(["switch_off", "switch_on", "reset_totp", "resend", "change_role"])(
    "%s on your own account is refused (409) after the gate, with nothing else called",
    async (action) => {
      const t = setup();
      const input = {
        user_id: CALLER.toUpperCase(),
        ...(action === "change_role" ? { role: "ops" } : {}),
      };
      const res = await handle(post({ action, input }), t.deps);
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ error: SELF_ERROR });
      expect(t.calls).toHaveLength(1);
      expect(t.authFactory).not.toHaveBeenCalled();
    },
  );
});

describe("switch_off and switch_on", () => {
  it("switch_off: one RPC under the caller's JWT, which switches off and signs out; no Auth call", async () => {
    const t = setup();
    const res = await handle(post({ ...switchOff, trace_id: "trace-a7a-0001" }), t.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      action: "switch_off",
      data: { user_id: TARGET, role: "sales", active: false, sessions_revoked: 2 },
      trace_id: "trace-a7a-0001",
    });
    const apply = t.rpcCalls()[1]!;
    expect(apply.url).toBe(`${DB}/rest/v1/rpc/staff_admin_apply`);
    // No actor argument: the database takes the actor from the verified token.
    expect(apply.body).toEqual({
      p_action: "switch_off",
      p_user_id: TARGET,
      p_trace_id: "trace-a7a-0001",
    });
    expect(apply.headers.get("authorization")).toBe(`Bearer ${USER_JWT}`);
    expect(apply.headers.get("apikey")).toBe(ANON);
    expect(apply.headers.get("x-trace-id")).toBe("trace-a7a-0001");
    expect(t.serviceCalls()).toHaveLength(0);
    expect(t.authFactory).not.toHaveBeenCalled();
  });

  it("the last active superadmin is refused with the database's sentence (409)", async () => {
    const t = setup(
      backend({
        "POST /rest/v1/rpc/staff_admin_apply": () =>
          pgError(
            409,
            "PT409",
            "this is the last active owner (superadmin): switch someone else on as owner first",
          ),
      }),
    );
    const res = await handle(post(switchOff), t.deps);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("last active owner") });
  });

  it("switch_on: one RPC", async () => {
    const t = setup();
    const res = await handle(post({ action: "switch_on", input: { user_id: TARGET } }), t.deps);
    expect(res.status).toBe(200);
    expect(t.rpcCalls().map((c) => c.body?.p_action)).toEqual([undefined, "switch_on"]);
  });

  it("a timeout of the write is reported as unknown (504), never retried", async () => {
    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    const t = setup(
      backend({ "POST /rest/v1/rpc/staff_admin_apply": () => Promise.reject(timeout) }),
    );
    const res = await handle(post(switchOff), t.deps);
    expect(res.status).toBe(504);
    expect(await res.json()).toMatchObject({ error: TIMEOUT_ERROR });
    expect(t.rpcCalls()).toHaveLength(2);
  });
});

describe("reset_totp", () => {
  it("checks first, deletes every TOTP factor through Auth (service role), then signs out", async () => {
    const t = setup();
    const res = await handle(post({ action: "reset_totp", input: { user_id: TARGET } }), t.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      data: { user_id: TARGET, factors_removed: 2, sessions_revoked: 3 },
    });
    expect(t.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual([
      "POST /rest/v1/rpc/staff_admin_caller",
      "POST /rest/v1/rpc/staff_admin_apply",
      `GET /auth/v1/admin/users/${TARGET}/factors`,
      `DELETE /auth/v1/admin/users/${TARGET}/factors/${TOTP_1}`,
      `DELETE /auth/v1/admin/users/${TARGET}/factors/${TOTP_2}`,
      "POST /rest/v1/rpc/staff_admin_apply",
    ]);
    expect(t.rpcCalls().map((c) => c.body?.p_action)).toEqual([
      undefined,
      "reset_totp",
      "sign_out",
    ]);
    // The service-role key goes only to Auth; the caller's JWT only to the database.
    for (const c of t.calls) {
      const toAuth = c.url.includes("/auth/v1/");
      expect(c.headers.get("apikey")).toBe(toAuth ? SERVICE : ANON);
      expect(c.headers.get("authorization")).toBe(
        toAuth ? `Bearer ${SERVICE}` : `Bearer ${USER_JWT}`,
      );
    }
  });

  it("does nothing through Auth when the database refuses the target", async () => {
    const t = setup(
      backend({
        "POST /rest/v1/rpc/staff_admin_apply": () => pgError(404, "PT404", "no such staff member"),
      }),
    );
    const res = await handle(post({ action: "reset_totp", input: { user_id: TARGET } }), t.deps);
    expect(res.status).toBe(404);
    expect(t.serviceCalls()).toHaveLength(0);
  });

  it("a failed factor delete stops before signing out, and says to run it again (502)", async () => {
    const t = setup(
      backend({
        [`DELETE /auth/v1/admin/users/${TARGET}/factors/${TOTP_2}`]: () =>
          new Response(JSON.stringify({ code: 500, msg: "pq: internal auth detail" }), {
            status: 500,
          }),
      }),
    );
    const res = await handle(post({ action: "reset_totp", input: { user_id: TARGET } }), t.deps);
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).toContain("run it again");
    expect(text).not.toContain("internal auth detail");
    expect(t.rpcCalls().map((c) => c.body?.p_action)).toEqual([undefined, "reset_totp"]);
  });
});

describe("change_role", () => {
  it("one RPC under the caller's JWT, answered with both roles; no Auth call", async () => {
    const t = setup();
    const res = await handle(post({ ...changeRole, trace_id: "trace-a7b-0001" }), t.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      action: "change_role",
      data: { user_id: TARGET, role: "finance", previous_role: "sales", active: true },
      trace_id: "trace-a7b-0001",
    });
    const call = t.rpcCalls()[1]!;
    expect(call.url).toBe(`${DB}/rest/v1/rpc/staff_admin_change_role`);
    // No actor argument: the database takes the actor from the verified token.
    expect(call.body).toEqual({
      p_user_id: TARGET,
      p_role: "finance",
      p_trace_id: "trace-a7b-0001",
    });
    expect(call.headers.get("authorization")).toBe(`Bearer ${USER_JWT}`);
    expect(call.headers.get("apikey")).toBe(ANON);
    expect(t.rpcCalls()).toHaveLength(2);
    expect(t.authFactory).not.toHaveBeenCalled();
  });

  it.each([
    [409, "PT409", "this is the last active owner (superadmin): make someone else an owner first"],
    [409, "PT409", "this person already has this role"],
    [404, "PT404", "no such staff member"],
  ])("passes on the database's refusal (%i %s)", async (status, code, message) => {
    const t = setup(
      backend({
        "POST /rest/v1/rpc/staff_admin_change_role": () => pgError(status, code, message),
      }),
    );
    const res = await handle(post(changeRole), t.deps);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ error: message });
  });

  it.each([
    ["two owners crossed and Postgres stopped this one", 500, "40P01", "deadlock detected"],
    ["the migration isn't applied yet", 404, "PGRST202", "Could not find the function public.x"],
  ])("%s: a generic 500, nothing of the database's text", async (_n, status, code, message) => {
    const t = setup(
      backend({
        "POST /rest/v1/rpc/staff_admin_change_role": () => pgError(status, code, message),
      }),
    );
    const res = await handle(post(changeRole), t.deps);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain(message);
  });
});

describe("invite", () => {
  it("sends the invite through Auth with the redirect, then saves the role under the caller's JWT", async () => {
    const t = setup();
    const res = await handle(post(inviteBody), t.deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      action: "invite",
      data: { user_id: NEW_USER, role: "ops", active: true },
    });
    const sent = t.calls[1]!;
    expect(sent.url).toBe(`${DB}/auth/v1/invite?redirect_to=${encodeURIComponent(REDIRECT)}`);
    expect(sent.body).toEqual({ email: EMAIL });
    expect(sent.headers.get("apikey")).toBe(SERVICE);
    const saved = t.calls[2]!;
    expect(saved.url).toBe(`${DB}/rest/v1/rpc/staff_admin_invite`);
    expect(saved.headers.get("authorization")).toBe(`Bearer ${USER_JWT}`);
    expect(saved.body).toEqual({
      p_user_id: NEW_USER,
      p_role: "ops",
      p_display_name: "New Person",
      p_trace_id: "generated-trace-0001",
    });
  });

  it("an email that already has an account: 409, no role saved, Auth's text not echoed", async () => {
    const t = setup(
      backend({
        "POST /auth/v1/invite": () =>
          new Response(
            JSON.stringify({ code: 422, error_code: "email_exists", msg: "internal auth detail" }),
            { status: 422 },
          ),
      }),
    );
    const res = await handle(post(inviteBody), t.deps);
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain("internal auth detail");
    expect(t.rpcCalls()).toHaveLength(1);
  });

  it("Auth's email limit is 429 with Retry-After; any other Auth failure is 502", async () => {
    const t1 = setup(
      backend({
        "POST /auth/v1/invite": () =>
          new Response(JSON.stringify({ error_code: "over_email_send_rate_limit" }), {
            status: 429,
          }),
      }),
    );
    const r1 = await handle(post(inviteBody), t1.deps);
    expect(r1.status).toBe(429);
    expect(r1.headers.get("retry-after")).toBe("60");
    const t2 = setup(
      backend({ "POST /auth/v1/invite": () => new Response("oops", { status: 500 }) }),
    );
    expect((await handle(post(inviteBody), t2.deps)).status).toBe(502);
  });

  it("the email is sent but the role refused: the database's reason, and that the email went", async () => {
    const t = setup(
      backend({
        "POST /rest/v1/rpc/staff_admin_invite": () =>
          pgError(409, "PT409", "this person is a brand user, not staff"),
      }),
    );
    const res = await handle(post(inviteBody), t.deps);
    expect(res.status).toBe(409);
    const json = (await res.json()) as { error: string };
    expect(json.error).toContain("invite email was sent");
    expect(json.error).toContain("brand user");
  });
});

describe("resend", () => {
  it("checks it's a pending invite, then sends the invite again; the email is never returned", async () => {
    const t = setup();
    const res = await handle(post({ action: "resend", input: { user_id: TARGET } }), t.deps);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(EMAIL);
    expect(JSON.parse(text)).toMatchObject({ data: { user_id: TARGET, sent: true } });
    expect(t.calls[1]!.body).toEqual({
      p_action: "resend",
      p_user_id: TARGET,
      p_trace_id: "generated-trace-0001",
    });
    expect(t.calls[2]!.url).toContain("/auth/v1/invite");
    expect(t.calls[2]!.body).toEqual({ email: EMAIL });
  });

  it("someone who has signed in: the database refuses, and Auth is not called", async () => {
    const t = setup(
      backend({
        "POST /rest/v1/rpc/staff_admin_apply": () =>
          pgError(409, "PT409", "this person has already accepted the invite and signed in"),
      }),
    );
    expect(
      (await handle(post({ action: "resend", input: { user_id: TARGET } }), t.deps)).status,
    ).toBe(409);
    expect(t.serviceCalls()).toHaveLength(0);
  });

  it("an account Auth says is already confirmed: 409 'already accepted'", async () => {
    const t = setup(
      backend({
        "POST /auth/v1/invite": () =>
          new Response(JSON.stringify({ error_code: "email_exists" }), { status: 422 }),
      }),
    );
    const res = await handle(post({ action: "resend", input: { user_id: TARGET } }), t.deps);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: "This person has already accepted the invite.",
    });
  });
});

describe("CORS", () => {
  it("refuses another browser origin with no CORS headers and no calls", async () => {
    const t = setup();
    const res = await handle(post(switchOff, { origin: "https://evil.example.test" }), t.deps);
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(t.calls).toHaveLength(0);
  });

  it("answers the admin's preflight, and echoes only its exact origin", async () => {
    const t = setup();
    const pre = await handle(
      new Request("https://fn.example.test/staff-admin", {
        method: "OPTIONS",
        headers: { origin: ADMIN },
      }),
      t.deps,
    );
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe(ADMIN);
    expect(pre.headers.get("access-control-allow-methods")).toBe("POST, OPTIONS");
    const res = await handle(post(switchOff), t.deps);
    expect(res.headers.get("access-control-allow-origin")).toBe(ADMIN);
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("POST only", async () => {
    const t = setup();
    const res = await handle(
      new Request("https://fn.example.test/staff-admin", {
        method: "GET",
        headers: { origin: ADMIN },
      }),
      t.deps,
    );
    expect(res.status).toBe(405);
  });
});

describe("logs", () => {
  it("never carry the service-role key, a token, an email or a name; every action is logged", async () => {
    const t = setup();
    for (const body of [
      inviteBody,
      switchOff,
      { action: "reset_totp", input: { user_id: TARGET } },
      { action: "resend", input: { user_id: TARGET } },
      changeRole,
    ]) {
      await handle(post(body), t.deps);
    }
    const text = JSON.stringify(t.lines);
    for (const secret of [SERVICE, USER_JWT, EMAIL, "new.person", "New Person"]) {
      expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
    }
    const requests = t.lines.filter((l) => l.event === "staff_admin_request");
    expect(requests.map((l) => l.fields.action)).toEqual([
      "invite",
      "switch_off",
      "reset_totp",
      "resend",
      "change_role",
    ]);
    expect(requests.every((l) => l.fields.outcome === "done" && l.level === "info")).toBe(true);
    expect(
      t.lines.some((l) => l.event === "staff_admin_step" && l.fields.step === "auth_delete_factor"),
    ).toBe(true);
  });

  it("the source never logs the key, and reads it only in index.ts", () => {
    const dir = fileURLToPath(new URL("./", import.meta.url));
    for (const file of readdirSync(dir).filter(
      (f) => f.endsWith(".ts") && !f.endsWith(".test.ts"),
    )) {
      const src = readFileSync(dir + file, "utf8");
      expect(
        src.includes("SUPABASE_SERVICE_ROLE_KEY") && !/index\.ts|auth-admin\.ts/.test(file),
        file,
      ).toBe(false);
      expect(src, file).not.toMatch(/log\([^)]*serviceKey/);
    }
  });
});

// The contract with the database: each RPC exists with exactly the parameters sent, and is granted
// to authenticated by name.
describe("contract with the migrations", () => {
  const dir = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
  const sql = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(dir + f, "utf8"))
    .join("\n");

  function params(name: string): string[] {
    const re = new RegExp(`create or replace function public\\.${name}\\(([^)]*)\\)`, "gi");
    const all = [...sql.matchAll(re)];
    expect(all.length, `public.${name} is defined`).toBeGreaterThan(0);
    return all
      .at(-1)![1]!
      .split(",")
      .map((p) => p.trim().split(/\s+/)[0]!)
      .filter(Boolean);
  }

  it("sends exactly each RPC's parameters, and each is granted to authenticated", async () => {
    const t = setup();
    await handle(post(inviteBody), t.deps);
    await handle(post({ action: "reset_totp", input: { user_id: TARGET } }), t.deps);
    await handle(post(changeRole), t.deps);
    for (const c of t.rpcCalls()) {
      const name = new URL(c.url).pathname.split("/").at(-1)!;
      expect(Object.keys(c.body ?? {}).sort()).toEqual(params(name).sort());
      expect(sql).toMatch(
        new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to authenticated;`),
      );
    }
  });

  it("the gate is require_superadmin, which needs the access area and the superadmin role", () => {
    expect(sql).toMatch(
      /function public\.staff_admin_caller\(\)[\s\S]*?app_auth\.require_superadmin\(\)/,
    );
    expect(sql).toMatch(
      /function app_auth\.require_superadmin\(\)[\s\S]*?require_staff\('access', 'w'\)[\s\S]*?is distinct from 'superadmin'/,
    );
  });
});
