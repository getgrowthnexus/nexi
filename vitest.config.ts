import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // PGlite boots a full Postgres per test DB; under parallel load that can pass 5s.
    testTimeout: 30_000,
    projects: ["packages/*", "apps/orchestrator", "apps/bridge", "apps/web"],
  },
});
