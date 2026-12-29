import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { Logger } from "../shared/log.ts";
import { GENERIC_ERROR } from "./errors.ts";
import { attemptLimiter } from "./limit.ts";
import { MAX_BATCH, TIMEOUT_ERROR, handle, unverifiedClaims, type MutateDeps } from "./mutate.ts";

const URL_BASE = "https://db.example.test";
const ANON = "anon-publishable-key";
const ADMIN = "https://admin.example.test";
const ID = "11111111-2222-3333-4444-555555555555";

const b64url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64").replace(/=+$/, "").replace(/\+/g, "-");
const jwtFor = (claims: Record<string, unknown>) =>
  `${b64url({ alg: "ES256", typ: "JWT" })}.${b64url(claims)}.signature`;
const USER_JWT = jwtFor({ sub: ID, role: "authenticated", aal: "aal2" });

interface Call {
  url: string;
  init: RequestInit;
  headers: Headers;
  body: Record<string, unknown>;
}

function setup(
  answers: (call: Call, index: number) => Response | Promise<Response> = () =>
    new Response(JSON.stringify({ id: ID }), { status: 200 }),
  overrides: Partial<MutateDeps> = {},
) {
  const calls: Call[] = [];
  const lines: { level: string; event: string; fields: Record<string, unknown> }[] = [];
  const log: Logger = (level, event, fields = {}) => lines.push({ level, event, fields });
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      init: init ?? {},
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
    };
    calls.push(call);
    return answers(call, calls.length - 1);
  });
  const deps: MutateDeps = {
    supabaseUrl: URL_BASE,
    anonKey: ANON,
    allowedOrigins: [ADMIN],
    fetch: fetchFn as unknown as typeof fetch,
    log,
    limiter: attemptLimiter(() => 0),
    newTraceId: () => "generated-trace-0001",
    ...overrides,
  };
  return { deps, calls, lines, fetchFn };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://fn.example.test/admin-mutate", {
    method: "POST",
    headers: {
      authorization: `Bearer ${USER_JWT}`,
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const softDelete = { action: "soft_delete", input: { entity: "brand", id: ID } };
const pgError = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ code, message, details: null, hint: null }), { status });

describe("the caller's token", () => {
  it("is required: 401 without it, and the database is never called", async () => {
    const { deps, fetchFn } = setup();
    const res = await handle(post(softDelete, { authorization: "" }), deps);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "Sign in required." });
    const notJwt = await handle(post(softDelete, { authorization: "Bearer not-a-jwt" }), deps);
    expect(notJwt.status).toBe(401);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("is the one sent to PostgREST, with the publishable key and never the service role", async () => {
    const { deps, calls } = setup();
    const res = await handle(post(softDelete), deps);
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call!.url).toBe(`${URL_BASE}/rest/v1/rpc/admin_soft_delete`);
    expect(call!.init.method).toBe("POST");
    expect(call!.headers.get("authorization")).toBe(`Bearer ${USER_JWT}`);
    expect(call!.headers.get("apikey")).toBe(ANON);
    expect(call!.init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each(["service_role", "anon"])("refuses a %s token before any call", async (role) => {
    const { deps, fetchFn } = setup();
    const token = jwtFor({ role, iss: "supabase" });
    const res = await handle(post(softDelete, { authorization: `Bearer ${token}` }), deps);
    expect(res.status).toBe(401);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("decodes claims without trusting them", () => {
    expect(unverifiedClaims(USER_JWT)).toMatchObject({ role: "authenticated" });
    expect(unverifiedClaims("a.b")).toBeNull();
    expect(unverifiedClaims("a.!!!.c")).toBeNull();
  });
});

describe("the service-role key", () => {
  it("appears nowhere in the function's source", () => {
    for (const file of ["index.ts", "mutate.ts", "registry.ts", "errors.ts", "limit.ts"]) {
      const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
      expect(source, file).not.toMatch(/SERVICE_ROLE|service_role_key|SUPABASE_SECRET/i);
    }
  });
});

describe("validation", () => {
  it("answers 400 with field messages, and calls nothing", async () => {
    const { deps, fetchFn } = setup();
    const res = await handle(
      post({ action: "soft_delete", input: { entity: "trim", id: "x" } }),
      deps,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { fields: { path: string }[] };
    expect(body.fields.map((f) => f.path).sort()).toEqual(["input.entity", "input.id"]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refuses an unknown action, extra keys and a bad trace id", async () => {
    const { deps } = setup();
    for (const body of [
      { action: "drop_table", input: {} },
      { ...softDelete, extra: 1 },
      { ...softDelete, trace_id: "has spaces in it" },
      { items: [] },
    ]) {
      expect((await handle(post(body), deps)).status).toBe(400);
    }
  });

  it("refuses a body that isn't a JSON object, or is too large", async () => {
    const { deps } = setup();
    expect((await handle(post("[1,2]"), deps)).status).toBe(400);
    expect((await handle(post("{nope"), deps)).status).toBe(400);
    expect((await handle(post(`{"a":"${"x".repeat(70_000)}"}`), deps)).status).toBe(413);
  });
});

describe("error mapping", () => {
  it.each([
    [403, "42501", "not allowed: the sales role cannot change things in the catalogue area", 403],
    [404, "PT404", "no such brand", 404],
    [409, "PT409", "this brand is live: pause it before deleting it", 409],
    [429, "PT429", "too many changes: at most 60 a minute. Try again in a minute", 429],
    [400, "22023", "id is required", 400],
  ])("PostgREST %i %s → %s", async (httpStatus, code, message, expected) => {
    const { deps } = setup(() => pgError(httpStatus, code, message));
    const res = await handle(post(softDelete), deps);
    expect(res.status).toBe(expected);
    expect(await res.json()).toEqual({
      action: "soft_delete",
      error: message,
      trace_id: "generated-trace-0001",
    });
    if (expected === 429) expect(res.headers.get("retry-after")).toBe("60");
  });

  it("anything else is a 500 with a generic sentence and the trace id", async () => {
    const internal = 'relation "app_auth.staff_write_hits" does not exist';
    const { deps, lines } = setup(() => pgError(500, "42P01", internal));
    const res = await handle(post(softDelete), deps);
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      action: "soft_delete",
      error: GENERIC_ERROR,
      trace_id: "generated-trace-0001",
    });
    expect(text).not.toContain("staff_write_hits");
    expect(JSON.stringify(lines)).not.toContain("staff_write_hits");
    expect(lines.find((l) => l.event === "admin_mutate_item")?.level).toBe("error");
  });

  it("a timeout is reported as unknown, and not retried", async () => {
    const { deps, fetchFn } = setup(() => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });
    const res = await handle(post(softDelete), deps);
    expect(res.status).toBe(504);
    expect(await res.json()).toMatchObject({ error: TIMEOUT_ERROR });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("an unreachable database is a 502, not retried", async () => {
    const { deps, fetchFn } = setup(() => {
      throw new TypeError("fetch failed");
    });
    expect((await handle(post(softDelete), deps)).status).toBe(502);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe("batches", () => {
  const item = (id: string) => ({ action: "restore", input: { entity: "model", id } });
  const ids = Array.from(
    { length: MAX_BATCH + 1 },
    (_, i) => `11111111-2222-3333-4444-${String(i).padStart(12, "0")}`,
  );

  it(`runs up to ${MAX_BATCH} in order`, async () => {
    const { deps, calls } = setup((call) => new Response(JSON.stringify({ id: call.body.p_id })));
    const res = await handle(post({ items: ids.slice(0, MAX_BATCH).map(item) }), deps);
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.body.p_id)).toEqual(ids.slice(0, MAX_BATCH));
    const body = (await res.json()) as { ok: boolean; results: { outcome: string }[] };
    expect(body.ok).toBe(true);
    expect(body.results.every((r) => r.outcome === "done")).toBe(true);
  });

  it(`refuses more than ${MAX_BATCH}, calling nothing`, async () => {
    const { deps, fetchFn } = setup();
    const res = await handle(post({ items: ids.map(item) }), deps);
    expect(res.status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("stops at the first failure, with a result per item", async () => {
    const { deps, calls } = setup((_call, i) =>
      i === 1 ? pgError(409, "PT409", "this model is published") : new Response("{}"),
    );
    const res = await handle(post({ items: ids.slice(0, 4).map(item) }), deps);
    expect(res.status).toBe(409);
    expect(calls).toHaveLength(2);
    const body = (await res.json()) as { ok: boolean; results: unknown[] };
    expect(body.ok).toBe(false);
    expect(body.results).toEqual([
      { action: "restore", outcome: "done", data: {} },
      { action: "restore", outcome: "failed", status: 409, error: "this model is published" },
      { action: "restore", outcome: "skipped" },
      { action: "restore", outcome: "skipped" },
    ]);
  });

  it("validates every item before running any", async () => {
    const { deps, fetchFn } = setup();
    const res = await handle(
      post({ items: [item(ID), { action: "restore", input: { entity: "model" } }] }),
      deps,
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { fields: { path: string }[] }).fields[0]?.path).toBe(
      "items.1.input.id",
    );
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("the trace id", () => {
  it("is generated when absent and passed as p_trace_id and X-Trace-Id", async () => {
    const { deps, calls } = setup();
    const res = await handle(post(softDelete), deps);
    expect(calls[0]!.body).toEqual({
      p_entity: "brand",
      p_id: ID,
      p_trace_id: "generated-trace-0001",
    });
    expect(calls[0]!.headers.get("x-trace-id")).toBe("generated-trace-0001");
    expect(res.headers.get("x-trace-id")).toBe("generated-trace-0001");
  });

  it("comes from the body first, then the header, to every item and log line", async () => {
    const { deps, calls, lines } = setup();
    await handle(
      post(
        { items: [softDelete, softDelete], trace_id: "body-trace-0001" },
        { "x-trace-id": "header-trace-0001" },
      ),
      deps,
    );
    expect(calls.map((c) => c.body.p_trace_id)).toEqual(["body-trace-0001", "body-trace-0001"]);
    expect(lines.every((l) => l.fields.trace_id === "body-trace-0001")).toBe(true);

    const second = setup();
    await handle(post(softDelete, { "x-trace-id": "header-trace-0001" }), second.deps);
    expect(second.calls[0]!.body.p_trace_id).toBe("header-trace-0001");
  });

  it("is not sent as an argument to a read that takes none", async () => {
    const { deps, calls } = setup(() => new Response("[]"));
    await handle(post({ action: "recycle_bin", input: { entity: "model" } }), deps);
    expect(calls[0]!.url).toBe(`${URL_BASE}/rest/v1/rpc/admin_recycle_bin`);
    expect(calls[0]!.body).toEqual({ p_entity: "model" });
    expect(calls[0]!.headers.get("x-trace-id")).toBe("generated-trace-0001");
  });
});

describe("logs", () => {
  it("never hold a revealed phone, an exported lead or a note", async () => {
    const PHONE = "+999 100 200 300";
    const { deps, lines } = setup(
      () => new Response(JSON.stringify({ value: PHONE, rows: [{ phone: PHONE }] })),
    );
    const none = { market: null, type: null, status: null, from: null, to: null };
    const items = [
      { action: "reveal_lead_contact", input: { id: ID, field: "phone" } },
      { action: "export_leads", input: none },
      { action: "add_lead_note", input: { id: ID, note: "Private words" } },
      { action: "set_lead_status", input: { id: ID, status: "won" } },
    ];
    const res = await handle(post({ items }), deps);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain(PHONE);
    expect(lines).toHaveLength(5);
    expect(JSON.stringify(lines)).not.toMatch(/999|Private/);
    expect(lines[3]?.fields).toMatchObject({ status: 200, lead_status: "won" });
  });

  it("carry the trace id, action and outcome, and ids only", async () => {
    const { deps, lines } = setup();
    await handle(
      post({
        action: "set_brand_link_market",
        input: { organisation_id: ID, brand_id: "demo-brand", market: "zz" },
      }),
      deps,
    );
    const item = lines.find((l) => l.event === "admin_mutate_item");
    expect(item?.fields).toMatchObject({
      trace_id: "generated-trace-0001",
      action: "set_brand_link_market",
      rpc: "admin_set_brand_link_market",
      area: "clients",
      outcome: "done",
      organisation_id: ID,
      brand_id: "demo-brand",
    });
    expect(lines.find((l) => l.event === "admin_mutate_request")?.fields).toMatchObject({
      outcome: "done",
      status: 200,
    });
    expect(JSON.stringify(lines)).not.toContain('"zz"');
    expect(JSON.stringify(lines)).not.toContain(USER_JWT);
  });
});

describe("CORS", () => {
  it("answers the admin's preflight with its own origin, no wildcard, no credentials", async () => {
    const { deps } = setup();
    const res = await handle(
      new Request("https://fn.example.test/admin-mutate", {
        method: "OPTIONS",
        headers: { origin: ADMIN },
      }),
      deps,
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(ADMIN);
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    expect(res.headers.get("access-control-allow-headers")).toContain("authorization");
    expect(res.headers.get("vary")).toBe("Origin");
  });

  it("refuses another origin, with no CORS headers and no call", async () => {
    const { deps, fetchFn } = setup();
    const preflight = await handle(
      new Request("https://fn.example.test/admin-mutate", {
        method: "OPTIONS",
        headers: { origin: "https://evil.example.test" },
      }),
      deps,
    );
    expect(preflight.status).toBe(403);
    expect(preflight.headers.get("access-control-allow-origin")).toBeNull();
    const res = await handle(post(softDelete, { origin: "https://evil.example.test" }), deps);
    expect(res.status).toBe(403);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("lets the admin read every answer from its origin", async () => {
    const { deps } = setup(() => pgError(404, "PT404", "no such brand"));
    const res = await handle(post(softDelete, { origin: ADMIN }), deps);
    expect(res.status).toBe(404);
    expect(res.headers.get("access-control-allow-origin")).toBe(ADMIN);
  });

  it("only takes POST", async () => {
    const { deps } = setup();
    const res = await handle(new Request("https://fn.example.test/admin-mutate"), deps);
    expect(res.status).toBe(405);
  });
});

describe("the light attempt limit", () => {
  it("counts batch items and answers 429 before calling the database", async () => {
    const { deps, fetchFn } = setup(undefined, { limiter: attemptLimiter(() => 0, 3) });
    expect((await handle(post({ items: [softDelete, softDelete] }), deps)).status).toBe(200);
    const res = await handle(post({ items: [softDelete, softDelete] }), deps);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("opens again in the next minute and keeps callers apart", async () => {
    let now = 0;
    const limiter = attemptLimiter(() => now, 1);
    expect(limiter.take("a", 1)).toBe(true);
    expect(limiter.take("a", 1)).toBe(false);
    expect(limiter.take("b", 1)).toBe(true);
    now = 60_000;
    expect(limiter.take("a", 1)).toBe(true);
  });
});
