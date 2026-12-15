import { describe, expect, it } from "vitest";
import { GENERIC_ERROR, NOT_AUTHORIZED, SIGN_IN_AGAIN, mapRpcError } from "./errors.ts";

describe("mapRpcError", () => {
  it.each([
    ["42501", 403, "not allowed: two-step sign-in (aal2) is required"],
    ["PT404", 404, "no such brand"],
    ["PT409", 409, "this brand is live: pause it before deleting it"],
    ["PT429", 429, "too many changes: at most 60 a minute. Try again in a minute"],
    ["22023", 400, "unknown entity: must be brand or model"],
  ])("%s becomes %i with the RPC's own sentence", (code, status, message) => {
    expect(mapRpcError(400, { code, message, details: null, hint: null })).toEqual({
      status,
      error: message,
    });
  });

  it.each([
    ["23505", 'duplicate key value violates unique constraint "brands_slug_key"'],
    ["P0001", "something internal"],
    ["PGRST202", "Could not find the function public.admin_soft_delete"],
    ["57014", "canceling statement due to statement timeout"],
    ["XX000", "select * from app_auth.staff_write_hits"],
  ])("%s (anything else) becomes a generic 500 that echoes nothing", (code, message) => {
    const mapped = mapRpcError(500, { code, message });
    expect(mapped).toEqual({ status: 500, error: GENERIC_ERROR });
    expect(mapped.error).not.toContain(message);
  });

  it("never passes on Postgres's own permission message", () => {
    expect(
      mapRpcError(403, { code: "42501", message: "permission denied for function admin_restore" }),
    ).toEqual({ status: 403, error: NOT_AUTHORIZED });
  });

  it("asks the caller to sign in again when PostgREST refuses the token", () => {
    for (const code of ["PGRST301", "PGRST302", "PGRST303"]) {
      expect(mapRpcError(401, { code, message: "JWT expired" })).toEqual({
        status: 401,
        error: SIGN_IN_AGAIN,
      });
    }
    expect(mapRpcError(401, null)).toEqual({ status: 401, error: SIGN_IN_AGAIN });
  });

  it("handles bodies that aren't PostgREST errors", () => {
    expect(mapRpcError(502, null)).toEqual({ status: 500, error: GENERIC_ERROR });
    expect(mapRpcError(500, "oops")).toEqual({ status: 500, error: GENERIC_ERROR });
    expect(mapRpcError(404, { code: "PT404" })).toEqual({
      status: 404,
      error: "The request was refused.",
    });
  });

  it("keeps a message to one capped line", () => {
    const mapped = mapRpcError(400, { code: "22023", message: `bad\nvalue ${"x".repeat(400)}` });
    expect(mapped.error).not.toContain("\n");
    expect(mapped.error.length).toBeLessThanOrEqual(300);
  });
});
