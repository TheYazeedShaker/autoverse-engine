// Steps the browser tests share: the fake's switches, and signing in the way a person does.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { FIXTURE_PASSWORD, fixtureAccounts, staffEmail } from "./fake-stack/fixtures.mjs";
import { totp } from "./fake-stack/totp.mjs";

export const FAKE_URL = "http://127.0.0.1:54399";
export { staffEmail };

export async function control(name: string, payload: unknown = {}): Promise<unknown> {
  const res = await fetch(`${FAKE_URL}/__control/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`control ${name}: ${res.status}`);
  return res.json();
}

export async function mailbox(email: string): Promise<{ type: string; link: string }[]> {
  const res = await fetch(`${FAKE_URL}/__control/mailbox?email=${encodeURIComponent(email)}`);
  return (await res.json()) as { type: string; link: string }[];
}

/** The requests the fake has seen since the last reset (method and path), control calls left out. */
export async function requestLog(): Promise<{ method: string; path: string }[]> {
  return (await control("log")) as { method: string; path: string }[];
}

export function codeFor(email: string): string {
  const secret = fixtureAccounts().find((a) => a.email === email)?.totp;
  if (!secret) throw new Error(`no TOTP secret for ${email}`);
  return totp(secret);
}

export async function submitPassword(page: Page, email: string, password = FIXTURE_PASSWORD) {
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** Email and password, from the sign-in screen: lands on the TOTP step (aal1). */
export async function passwordStep(page: Page, email: string, next?: string) {
  await page.goto(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  await submitPassword(page, email);
  await expect(page).toHaveURL(/\/sign-in\/verify/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export async function enterCode(page: Page, code: string) {
  await page.getByRole("textbox", { name: "Six-digit code", exact: true }).fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
}

/** Password then TOTP: the person is on `next` (default: the home page) at aal2. */
export async function signInFully(page: Page, email: string, next?: string) {
  await passwordStep(page, email, next);
  await enterCode(page, codeFor(email));
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
}

/**
 * In the shell (A3b), on an area's page: its heading, and the account menu's button naming the person
 * and their role ("Fixture ops, Operations").
 */
export async function expectShell(page: Page, who: string, area = "Overview") {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(area);
  await expect(
    page.getByRole("button", { name: `Your account: ${who}`, exact: true }),
  ).toBeVisible();
}

/** Opens the top bar's account menu (set a password, sign out). */
export async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: /^Your account: / }).click();
  await expect(page.getByRole("menu")).toBeVisible();
}

/**
 * Proof screenshots, only when PROOF_DIR is set (a folder in the OS temp folder, never the repo:
 * CLAUDE.md rule B). Fixture accounts only.
 */
export async function proof(page: Page, name: string) {
  const dir = process.env.PROOF_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
}
