// @vitest-environment jsdom
// The page a staff invite lands on: the script that drops the rest of the address carries the
// request's nonce, and neither it nor the page reads what it drops.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { welcomeCopy } from "../../lib/copy";
import { contentSecurityPolicy, nonceFrom } from "../../lib/csp";
import WelcomePage from "./page";

const nonce = "bm9uY2UtZml4dHVyZQ==";
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ "content-security-policy": contentSecurityPolicy(nonce, null) }),
}));

const SECRET = "access_token=fixture-token&refresh_token=fixture-refresh";
beforeEach(() => window.history.replaceState(null, "", `/welcome?error=x#${SECRET}`));
afterEach(cleanup);

it("drops the query and the fragment, in the script and again once running", async () => {
  const { container } = render(await WelcomePage());
  expect(window.location.href).toBe(`${window.location.origin}/welcome`);
  const script = container.querySelector("script");
  expect(script?.nonce).toBe(nonce);
  window.history.replaceState(null, "", `/welcome#${SECRET}`);
  new Function(script!.textContent!)();
  expect(window.location.href).toBe(`${window.location.origin}/welcome`);
});

it("offers one way on: the emailed link, then a password", async () => {
  const { container } = render(await WelcomePage());
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(welcomeCopy.title);
  expect(container.querySelectorAll("a, button")).toHaveLength(1);
  expect(screen.getByRole("link", { name: welcomeCopy.action }).getAttribute("href")).toBe(
    "/sign-in/link?next=%2Fset-password",
  );
  expect(container.innerHTML).not.toContain("fixture-token");
});

it("the sources never read the address's query or fragment", () => {
  for (const file of ["./page.tsx", "../../components/drop-address-extras.tsx"]) {
    const code = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8").replace(
      /^\s*\/\/.*$/gm,
      "",
    );
    expect(code).not.toMatch(/\.hash|\.search\b|\.href|searchParams|document\.URL/);
  }
});

it("finds a nonce only in a policy", () => {
  expect(nonceFrom(null)).toBeUndefined();
  expect(nonceFrom("default-src 'self'")).toBeUndefined();
});
