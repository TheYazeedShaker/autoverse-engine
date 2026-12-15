import { describe, expect, it } from "vitest";
import { adminCorsHeaders, decideOrigin, parseAdminOrigins } from "../shared/admin-cors.ts";

describe("parseAdminOrigins", () => {
  it("keeps exact origins and drops anything wider or malformed", () => {
    expect(
      parseAdminOrigins(
        " https://admin.example.test , http://localhost:3002,*,https://*.example.test,https://x.test/path,null,ftp://x.test,",
      ),
    ).toEqual({ origins: ["https://admin.example.test", "http://localhost:3002"], dropped: 5 });
    expect(parseAdminOrigins(undefined)).toEqual({ origins: [], dropped: 0 });
  });
});

describe("decideOrigin", () => {
  const allowed = ["https://admin.example.test"];
  it("allows only a listed origin, and treats no Origin as not a browser", () => {
    expect(decideOrigin("https://admin.example.test", allowed)).toEqual({
      kind: "allowed",
      origin: "https://admin.example.test",
    });
    expect(decideOrigin("https://ADMIN.example.test", allowed).kind).toBe("allowed");
    expect(decideOrigin("https://admin.example.test.evil.test", allowed).kind).toBe("refused");
    expect(decideOrigin("null", allowed).kind).toBe("refused");
    expect(decideOrigin(null, allowed).kind).toBe("none");
  });

  it("sends CORS headers only to an allowed origin", () => {
    expect(adminCorsHeaders({ kind: "none" })).toEqual({});
    expect(adminCorsHeaders({ kind: "refused" })).toEqual({});
    expect(
      adminCorsHeaders({ kind: "allowed", origin: "https://admin.example.test" }),
    ).toMatchObject({
      "access-control-allow-origin": "https://admin.example.test",
      vary: "Origin",
    });
  });
});
