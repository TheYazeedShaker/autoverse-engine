import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit and component tests. The browser tests (e2e/, Playwright) run separately: `pnpm e2e`.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**", "e2e/**"],
  },
});
