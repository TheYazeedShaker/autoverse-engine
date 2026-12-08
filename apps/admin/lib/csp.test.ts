import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, newNonce } from "./csp";

const directives = (policy: string) =>
  new Map(
    policy.split("; ").map((d) => {
      const [name, ...values] = d.split(" ");
      return [name ?? "", values] as const;
    }),
  );

describe("the admin's Content-Security-Policy", () => {
  const policy = directives(contentSecurityPolicy("abc123", "https://project.example.test/x"));

  it("runs only scripts carrying this request's nonce", () => {
    expect(policy.get("script-src")).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
  });

  it("never allows inline or eval'd script in production", () => {
    const scripts = policy.get("script-src") ?? [];
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it("lets the page talk only to itself and the project's origin", () => {
    expect(policy.get("connect-src")).toEqual(["'self'", "https://project.example.test"]);
  });

  it("is only the page's own origin when Supabase isn't configured", () => {
    expect(directives(contentSecurityPolicy("n", null)).get("connect-src")).toEqual(["'self'"]);
  });

  it.each([
    ["object-src", ["'none'"]],
    ["base-uri", ["'none'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
    ["default-src", ["'self'"]],
  ])("sets %s", (name, values) => {
    expect(policy.get(name)).toEqual(values);
  });

  it("gives eval to `next dev` only", () => {
    const dev = directives(contentSecurityPolicy("n", null, true));
    expect(dev.get("script-src")).toContain("'unsafe-eval'");
  });
});

describe("newNonce", () => {
  it("is 128 random bits, base64, different every time", () => {
    const nonces = new Set(Array.from({ length: 50 }, () => newNonce()));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) {
      expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    }
  });
});
