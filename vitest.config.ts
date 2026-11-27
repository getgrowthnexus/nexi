import { defineConfig } from "vitest/config";

const project = (name: string, root: string) => ({ extends: true as const, test: { name, root } });

export default defineConfig({
  test: {
    // PGlite boots a full Postgres per test DB; under parallel load that can pass 5s.
    testTimeout: 30_000,
    hookTimeout: 120_000,
    projects: [
      project("@nexi/shared", "packages/shared"),
      project("@nexi/db", "packages/db"),
      project("@nexi/orchestrator", "apps/orchestrator"),
      project("@nexi/bridge", "apps/bridge"),
      "apps/web",
    ],
  },
});
