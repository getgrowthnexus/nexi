import { defineConfig, devices } from "@playwright/test";

// E2E uses its own database (nexi_e2e) on the local Postgres 17 from `pnpm db:dev` (port 5433).
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5433/nexi_e2e";
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm next dev --port ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e",
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      ELEVENLABS_BASE_URL: "http://127.0.0.1:3199",
      ELEVENLABS_API_KEY: "test-elevenlabs-key",
      VOICE_CACHE_DIR: ".voice-cache-e2e",
    },
  },
});
