import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { Logger } from "../shared/log.ts";
import { emails } from "./email.ts";
import { handle, NO_EMAIL, NOT_SAVED, TIMEOUT_ERROR, UNREACHABLE_ERROR } from "./handler.ts";
import { studioRedirect } from "./redirect.ts";

const DB = "https://db.example.test";
const [ANON, SERVICE] = ["anon-publishable-key", "service-role-fixture"];
const ADMIN = "https://admin.example.test";
const STUDIO = "https://studio.example.test/";
const ORG = "66666666-7777-8888-9999-000000000000";
const PERSON = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const EMAIL = "new.person@example.test";
const TRACE = "trace-0001-abcd";

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwtFor = (role: string) => `${part({ alg: "ES256" })}.${part({ role })}.signature`;
const USER_JWT = jwtFor("authenticated");

interface Call {
  path: string;
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}
type Answer = (call: Call, nth: number) => Response | Promise<Response>;
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const refuse = (status: number, body: object) =>
  new Response(JSON.stringify({ message: "internal text", ...body }), { status });
const invited = (arrived: boolean) => () =>
  ok({ result: "invited", user_id: PERSON, role: "viewer", arrived });

const INVITE = "/rest/v1/rpc/client_people_invite";
const RESEND = "/rest/v1/rpc/client_people_resend";
const MAIL = "/auth/v1/invite";
const LINK = "/auth/v1/otp";

/** The database and Auth, by path; a call no test expects fails it. */
function setup(routes: Record<string, Answer>) {
  const calls: Call[] = [];
  const lines: { level: string; event: string; fields: Record<string, unknown> }[] = [];
  const log: Logger = (level, event, fields = {}) => lines.push({ level, event, fields });
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const path = new URL(url).pathname;
    const call = {
      url,
      path,
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    };
    const route = routes[path];
    if (!route) throw new Error(`unexpected call: ${path}`);
    calls.push(call);
    return route(call, calls.filter((c) => c.path === path).length);
  }) as unknown as typeof fetch;
  const factory = vi.fn(() =>
    emails({ supabaseUrl: DB, serviceKey: SERVICE, fetch: f, redirectTo: STUDIO }),
  );
  const send = async (body: unknown, headers: Record<string, string> = {}, method = "POST") => {
    const response = await handle(
      new Request("https://fn.example.test/client-people", {
        method,
        headers: { origin: ADMIN, authorization: `Bearer ${USER_JWT}`, ...headers },
        ...(method === "POST"
          ? { body: typeof body === "string" ? body : JSON.stringify(body) }
          : {}),
      }),
      {
        supabaseUrl: DB,
        anonKey: ANON,
        allowedOrigins: [ADMIN],
        fetch: f,
        emails: factory,
        log,
        newTraceId: () => TRACE,
      },
    );
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      json: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
    };
  };
  return { calls, lines, factory, send, paths: () => calls.map((c) => c.path) };
}

const invite = {
  action: "invite",
  input: { organisation_id: ORG, email: ` ${EMAIL.toUpperCase()} `, role: "viewer" },
};
const resend = { action: "resend", input: { organisation_id: ORG, user_id: PERSON } };

describe("who may ask", () => {
  it("refuses another origin, no token, another kind of token and another method, before any call", async () => {
    const t = setup({});
    expect((await t.send(invite, { origin: "https://evil.example.test" })).status).toBe(403);
    expect((await t.send(invite, { authorization: "" })).status).toBe(401);
    for (const role of ["anon", "service_role"])
      expect((await t.send(invite, { authorization: `Bearer ${jwtFor(role)}` })).status).toBe(401);
    expect((await t.send(null, {}, "GET")).status).toBe(405);
    const preflight = await t.send(null, {}, "OPTIONS");
    expect(preflight.headers.get("access-control-allow-origin")).toBe(ADMIN);
    expect(t.calls).toEqual([]);
    expect(t.factory).not.toHaveBeenCalled();
  });

  it("leaves the decision to the database, and sends nothing when it says no", async () => {
    const message = "not allowed: the finance role cannot change things in the clients area";
    for (const [body, path] of [
      [invite, INVITE],
      [resend, RESEND],
    ] as const) {
      const t = setup({ [path]: () => refuse(403, { code: "42501", message }) });
      expect(await t.send(body)).toMatchObject({ status: 403, json: { error: message } });
      expect(t.paths()).toEqual([path]);
      expect(t.factory).not.toHaveBeenCalled();
    }
  });
});

describe("invite", () => {
  it("somebody whose account works is saved first, then gets a sign-in link", async () => {
    const t = setup({ [INVITE]: invited(true), [LINK]: () => ok({}) });
    const r = await t.send(invite);
    expect(r).toMatchObject({
      status: 200,
      json: {
        action: "invite",
        data: { user_id: PERSON, sent: "sign_in_link" },
        trace_id: TRACE,
      },
    });
    expect(t.paths()).toEqual([INVITE, LINK]);
    const [save, link] = t.calls;
    expect(save?.body).toEqual({
      p_org_id: ORG,
      p_email: EMAIL,
      p_role: "viewer",
      p_trace_id: TRACE,
    });
    // The person's own token to the database; the service key only to Auth, and never to make an account.
    expect(save?.headers.get("apikey")).toBe(ANON);
    expect(save?.headers.get("authorization")).toBe(`Bearer ${USER_JWT}`);
    expect(link?.headers.get("apikey")).toBe(SERVICE);
    expect(link?.body).toEqual({ email: EMAIL, create_user: false });
    expect(new URL(link!.url).searchParams.get("redirect_to")).toBe(STUDIO);
  });

  it("somebody new gets the invitation that makes the account, then is saved", async () => {
    const t = setup({
      [INVITE]: (_, nth) => (nth === 1 ? ok({ result: "no_account" }) : invited(false)()),
      [MAIL]: () => ok({ id: PERSON }),
    });
    expect((await t.send(invite)).json.data).toEqual({ user_id: PERSON, sent: "invitation" });
    expect(t.paths()).toEqual([INVITE, MAIL, INVITE]);
    expect(new URL(t.calls[1]!.url).searchParams.get("redirect_to")).toBe(STUDIO);
  });

  it("somebody who never came gets the invitation again, or a link if they came meanwhile", async () => {
    const again = setup({ [INVITE]: invited(false), [MAIL]: () => ok({ id: PERSON }) });
    expect((await again.send(invite)).json.data).toMatchObject({ sent: "invitation" });
    const came = setup({
      [INVITE]: invited(false),
      [MAIL]: () => refuse(422, { error_code: "email_exists" }),
      [LINK]: () => ok({}),
    });
    expect((await came.send(invite)).json.data).toMatchObject({ sent: "sign_in_link" });
  });

  it("says which half is done when the other isn't", async () => {
    const noEmail = setup({
      [INVITE]: invited(true),
      [LINK]: () => refuse(429, { error_code: "over_email_send_rate_limit" }),
    });
    const r = await noEmail.send(invite);
    expect(r.status).toBe(429);
    expect(r.json.error).toBe(
      `${NO_EMAIL} Too many emails have been sent. Try again later. Send it again.`,
    );
    expect(r.headers.get("retry-after")).toBe("60");

    const notSaved = setup({
      [INVITE]: (_, nth) =>
        nth === 1
          ? ok({ result: "no_account" })
          : refuse(409, { code: "PT409", message: "every seat of this client's plan is taken" }),
      [MAIL]: () => ok({ id: PERSON }),
    });
    expect(await notSaved.send(invite)).toMatchObject({
      status: 409,
      json: {
        error: `${NOT_SAVED} every seat of this client's plan is taken. Invite them again.`,
      },
    });
  });

  it("puts nobody on the client when the invitation can't be sent", async () => {
    const t = setup({
      [INVITE]: () => ok({ result: "no_account" }),
      [MAIL]: () => refuse(500, {}),
    });
    expect((await t.send(invite)).status).toBe(502);
    expect(t.paths()).toEqual([INVITE, MAIL]);
  });
});

describe("resend", () => {
  it("writes to the address the database gives, and keeps it to itself", async () => {
    const t = setup({
      [RESEND]: () => ok({ user_id: PERSON, email: EMAIL, arrived: false }),
      [MAIL]: () => ok({ id: PERSON }),
    });
    const r = await t.send(resend);
    expect(r.json.data).toEqual({ user_id: PERSON, sent: "invitation" });
    expect(JSON.stringify(r.json)).not.toContain(EMAIL);
    expect(t.calls[1]?.body).toEqual({ email: EMAIL });
  });
});

describe("what goes wrong", () => {
  it("bad input is named by field, before the database is asked", async () => {
    const t = setup({});
    for (const [body, path] of [
      [{ ...invite, action: "remove" }, "action"],
      [{ ...invite, input: { ...invite.input, email: "nobody" } }, "input.email"],
      [{ ...invite, input: { ...invite.input, role: "admin" } }, "input.role"],
      [{ ...invite, input: { ...invite.input, organisation_id: "x" } }, "input.organisation_id"],
      [{ ...invite, input: { ...invite.input, redirect_to: "https://x.test" } }, "input"],
      [{ ...resend, input: { organisation_id: ORG } }, "input.user_id"],
    ] as const) {
      const r = await t.send(body);
      expect(r.status).toBe(400);
      expect((r.json.fields as { path: string }[])[0]?.path).toBe(path);
    }
    for (const body of ["[]", "nothing", "null"]) expect((await t.send(body)).status).toBe(400);
    expect((await t.send(`{"a":"${"x".repeat(5000)}"}`)).status).toBe(413);
    expect(t.calls).toEqual([]);
  });

  it("a database that is late, away or unclear sends no email", async () => {
    const late = Object.assign(new Error("late"), { name: "TimeoutError" });
    for (const [answer, status, error] of [
      [() => Promise.reject(late), 504, TIMEOUT_ERROR],
      [() => Promise.reject(new TypeError("away")), 502, UNREACHABLE_ERROR],
      [() => new Response("<html>", { status: 200 }), 502, undefined],
      [() => refuse(500, { code: "XX000", message: "relation secret_table" }), 500, undefined],
    ] as const) {
      const t = setup({ [INVITE]: answer });
      const r = await t.send(invite);
      expect(r.status).toBe(status);
      if (error) expect(r.json.error).toBe(error);
      expect(JSON.stringify(r.json)).not.toContain("secret_table");
      expect(t.factory).not.toHaveBeenCalled();
    }
  });

  it("logs ids and outcomes, never an address, a token or the key", async () => {
    const t = setup({ [INVITE]: invited(true), [LINK]: () => refuse(500, {}) });
    await t.send(invite);
    const text = JSON.stringify(t.lines);
    for (const secret of [EMAIL, USER_JWT, SERVICE, ANON, "internal text"])
      expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
    expect(t.lines.at(-1)).toMatchObject({
      level: "error",
      event: "client_people_request",
      fields: { action: "invite", organisation_id: ORG, trace_id: TRACE, status: 502 },
    });
  });
});

describe("where the emails' links land", () => {
  it("is an https address, or the function doesn't start", () => {
    expect(studioRedirect(` ${STUDIO} `)).toBe(STUDIO);
    expect(studioRedirect("http://localhost:3000/")).toBe("http://localhost:3000/");
    for (const bad of [
      undefined,
      "",
      "studio.example.test",
      "http://studio.example.test/",
      "https://a:b@studio.example.test/",
      `${STUDIO}#x`,
      "javascript:alert(1)",
    ])
      expect(studioRedirect(bad)).toBeNull();
  });

  it("is deployed with the gateway's own check off, as the other staff functions", () => {
    const toml = readFileSync(
      fileURLToPath(new URL("../../supabase/config.toml", import.meta.url)),
      "utf8",
    );
    expect(toml).toMatch(
      /\[functions\.client-people\]\nentrypoint = .*\nimport_map = .*\nverify_jwt = false/,
    );
  });
});
