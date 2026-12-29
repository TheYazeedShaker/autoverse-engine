import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { LIVE_SECRET } from "./e2e/fake-stack/live-facts.mjs";

// The admin's browser tests (A3a): the built admin (`next start`) against the contract fake of
// Supabase Auth, PostgREST and PostHog (e2e/fake-stack). No hosted project, no secrets, no Docker.
// Build first: `pnpm --filter @autoverse/admin build`, then `pnpm --filter @autoverse/admin e2e`.
//
// One worker: the tests share the fake's state and reset it before each test.

export const FAKE_PORT = 54399;
export const ADMIN_PORT = 3100;
/** A second admin on the same build with ADMIN_GOOGLE_SIGNIN "off": the Google button's off state. */
export const ADMIN_NO_GOOGLE_PORT = 3101;
export const FAKE_URL = `http://127.0.0.1:${FAKE_PORT}`;
const ADMIN_URL = `http://localhost:${ADMIN_PORT}`;
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["list"], ["github"]] : "list",
  // Anything Playwright writes goes to the OS temp folder: never the repository, never a CI upload.
  outputDir: path.join(os.tmpdir(), "autoverse-admin-e2e"),
  use: {
    baseURL: ADMIN_URL,
    trace: "off",
    screenshot: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node e2e/fake-stack/server.mjs ${FAKE_PORT}`,
      url: `${FAKE_URL}/auth/v1/.well-known/jwks.json`,
      reuseExistingServer: !CI,
    },
    {
      command: `pnpm exec next start -p ${ADMIN_PORT}`,
      url: `${ADMIN_URL}/sign-in`,
      reuseExistingServer: !CI,
      env: {
        SUPABASE_URL: FAKE_URL,
        SUPABASE_ANON_KEY: "sb_publishable_fixture",
        NEXT_PUBLIC_POSTHOG_KEY: "phc_fixture",
        NEXT_PUBLIC_POSTHOG_HOST: FAKE_URL,
        ADMIN_GOOGLE_SIGNIN: "on",
        ADMIN_CONFIGURATOR_URL: "https://configurator.example.test",
        ADMIN_SERVER_HOST: FAKE_URL,
        ADMIN_SERVER_SECRET: LIVE_SECRET,
        ADMIN_SHOWCASE_URL: FAKE_URL,
        POSTHOG_QUERY_HOST: FAKE_URL,
        POSTHOG_QUERY_API_KEY: "phx_fixture",
        POSTHOG_QUERY_PROJECT_ID: "1",
      },
    },
    {
      command: `pnpm exec next start -p ${ADMIN_NO_GOOGLE_PORT}`,
      url: `http://localhost:${ADMIN_NO_GOOGLE_PORT}/sign-in`,
      reuseExistingServer: !CI,
      env: {
        SUPABASE_URL: FAKE_URL,
        SUPABASE_ANON_KEY: "sb_publishable_fixture",
        NEXT_PUBLIC_POSTHOG_KEY: "phc_fixture",
        NEXT_PUBLIC_POSTHOG_HOST: FAKE_URL,
        // Explicitly off, whatever the shell running the tests has set.
        ADMIN_GOOGLE_SIGNIN: "off",
        // Page visits, today's server and the brochure site not connected, likewise.
        POSTHOG_QUERY_API_KEY: "",
        ADMIN_SERVER_SECRET: "",
        ADMIN_SHOWCASE_URL: "",
      },
    },
  ],
});
