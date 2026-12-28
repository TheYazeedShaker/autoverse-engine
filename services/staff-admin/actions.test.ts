import { describe, expect, it } from "vitest";
import { PLATFORM_ROLES } from "../shared/auth.ts";
import { ACTION_NAMES, parseRequest } from "./actions.ts";
import { AUTH_ERRORS, authAdmin, mapInviteError } from "./auth-admin.ts";
import { inviteRedirectFor } from "./redirect.ts";

const ID = "11111111-2222-3333-4444-555555555555";

function issues(body: unknown) {
  const r = parseRequest(body);
  if (r.ok) throw new Error("expected a validation failure");
  return r.issues;
}

describe("the envelope", () => {
  it("names a closed list of actions", () => {
    expect(ACTION_NAMES).toEqual([
      "invite",
      "resend",
      "switch_off",
      "switch_on",
      "reset_totp",
      "change_role",
    ]);
    expect(issues({ action: "delete", input: { user_id: ID } })[0]?.path).toBe("action");
    expect(issues({ action: "sign_out", input: { user_id: ID } })[0]?.path).toBe("action");
    expect(issues({ action: "switch_off", input: { user_id: ID }, extra: 1 })[0]?.path).toBe(
      "(body)",
    );
    expect(
      issues({ action: "switch_off", input: { user_id: ID }, trace_id: "bad id!" })[0]?.path,
    ).toBe("trace_id");
  });
});

describe("invite", () => {
  it("normalises the email and keeps the role and name", () => {
    const r = parseRequest({
      action: "invite",
      input: { email: " A.Person@Example.TEST ", role: "hr", display_name: "  A Person " },
      trace_id: "trace-0001-abcd",
    });
    expect(r).toEqual({
      ok: true,
      request: {
        action: "invite",
        input: { email: "a.person@example.test", role: "hr", display_name: "A Person" },
        traceId: "trace-0001-abcd",
      },
    });
  });

  it("takes each of the ten roles, superadmin included, and nothing else", () => {
    for (const role of PLATFORM_ROLES) {
      expect(parseRequest({ action: "invite", input: { email: "x@example.test", role } }).ok).toBe(
        true,
      );
    }
    for (const role of ["owner", "viewer", "content_editor", "support", "", null]) {
      expect(issues({ action: "invite", input: { email: "x@example.test", role } })[0]?.path).toBe(
        "input.role",
      );
    }
  });

  it("refuses bad emails, names and extra keys with field messages", () => {
    expect(issues({ action: "invite", input: { email: "not-an-email", role: "ops" } })).toEqual([
      { path: "input.email", message: "email must be an email address" },
    ]);
    expect(issues({ action: "invite", input: { role: "ops" } })[0]?.path).toBe("input.email");
    expect(
      issues({
        action: "invite",
        input: { email: `${"x".repeat(250)}@example.test`, role: "ops" },
      })[0]?.path,
    ).toBe("input.email");
    expect(
      issues({
        action: "invite",
        input: { email: "x@example.test", role: "ops", display_name: "x".repeat(121) },
      })[0]?.path,
    ).toBe("input.display_name");
    expect(
      issues({
        action: "invite",
        input: { email: "x@example.test", role: "ops", display_name: "two\nlines" },
      }),
    ).toEqual([{ path: "input.display_name", message: "display_name must be on one line" }]);
    expect(
      issues({
        action: "invite",
        input: { email: "x@example.test", role: "ops", display_name: "   " },
      })[0]?.path,
    ).toBe("input.display_name");
    // No actor, no brand, no active flag: unknown keys are refused.
    expect(
      issues({ action: "invite", input: { email: "x@example.test", role: "ops", actor_id: ID } })[0]
        ?.path,
    ).toBe("input");
  });
});

describe.each(["resend", "switch_off", "switch_on", "reset_totp"])("%s", (action) => {
  it("takes exactly one user_id (a UUID)", () => {
    expect(parseRequest({ action, input: { user_id: ID } })).toMatchObject({
      ok: true,
      request: { action, input: { user_id: ID } },
    });
    expect(issues({ action, input: { user_id: "nope" } })).toEqual([
      { path: "input.user_id", message: "user_id must be a UUID" },
    ]);
    expect(issues({ action, input: {} })[0]?.path).toBe("input.user_id");
    expect(issues({ action, input: { user_id: ID, role: "ops" } })[0]?.path).toBe("input");
    expect(issues({ action, input: null })[0]?.path).toBe("input");
  });
});

describe("change_role", () => {
  it("takes one user_id and one of the ten roles, and nothing else", () => {
    for (const role of PLATFORM_ROLES)
      expect(parseRequest({ action: "change_role", input: { user_id: ID, role } }).ok).toBe(true);
    for (const role of ["owner", "viewer", "content_editor", "", null, undefined])
      expect(issues({ action: "change_role", input: { user_id: ID, role } })[0]?.path).toBe(
        "input.role",
      );
    expect(issues({ action: "change_role", input: { role: "ops" } })[0]?.path).toBe(
      "input.user_id",
    );
    expect(
      issues({ action: "change_role", input: { user_id: ID, role: "ops", active: true } })[0]?.path,
    ).toBe("input");
  });
});

describe("STAFF_INVITE_REDIRECT", () => {
  const origins = ["https://admin.example.test", "http://localhost:3002"];
  it("must be an absolute URL on one of the admin's origins", () => {
    expect(inviteRedirectFor("https://admin.example.test/set-password", origins)).toBe(
      "https://admin.example.test/set-password",
    );
    expect(inviteRedirectFor("http://localhost:3002/set-password", origins)).toBe(
      "http://localhost:3002/set-password",
    );
    for (const bad of [
      undefined,
      "",
      "/set-password",
      "https://evil.example.test/set-password",
      "http://admin.example.test/set-password",
      "https://user:pw@admin.example.test/x",
      "https://admin.example.test/x#frag",
      "javascript:alert(1)",
    ]) {
      expect(inviteRedirectFor(bad, origins), String(bad)).toBeNull();
    }
  });
});

describe("the Auth admin client", () => {
  it("maps Auth's codes to its own sentences, never Auth's text", () => {
    expect(mapInviteError(422, "email_exists")).toMatchObject({
      status: 409,
      error: AUTH_ERRORS.alreadyRegistered,
    });
    expect(mapInviteError(422, "user_already_exists").status).toBe(409);
    expect(mapInviteError(429, undefined).status).toBe(429);
    expect(mapInviteError(400, "email_address_invalid").status).toBe(400);
    expect(mapInviteError(500, undefined)).toMatchObject({
      status: 502,
      error: AUTH_ERRORS.failed,
    });
  });

  it("refuses an invite answer with no user id, and keeps only well-formed factors", async () => {
    const answers: Response[] = [
      new Response(JSON.stringify({ email: "x@example.test" }), { status: 200 }),
      new Response(
        JSON.stringify([
          { id: ID, factor_type: "totp" },
          { id: "not-a-uuid", factor_type: "totp" },
          { factor_type: "totp" },
        ]),
        { status: 200 },
      ),
      new Response(JSON.stringify({ error_code: "user_not_found" }), { status: 404 }),
    ];
    const fetchFn = (async () => answers.shift()!) as unknown as typeof fetch;
    const auth = authAdmin({
      supabaseUrl: "https://db.example.test/",
      serviceKey: "k",
      fetch: fetchFn,
    });
    expect(await auth.invite("x@example.test", "https://admin.example.test/p")).toMatchObject({
      ok: false,
      status: 502,
    });
    expect(await auth.listFactors(ID)).toEqual({
      ok: true,
      data: [{ id: ID, factor_type: "totp" }],
    });
    expect(await auth.deleteFactor(ID, ID)).toMatchObject({ ok: false, status: 404 });
  });
});
