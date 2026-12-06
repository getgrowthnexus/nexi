import { createECDH } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { OWNER_STATE } from "./e2e/helpers";

// E2E uses its own database (nexi_e2e) on the local Postgres 17 from `pnpm db:dev` (port 5433).
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5433/nexi_e2e";
const PORT = 3100;
// Throwaway VAPID key pair for this run, so the push settings can render their real button.
const vapid = createECDH("prime256v1");
vapid.generateKeys();
export const E2E_VOICE_CACHE = join(tmpdir(), "nexi-voice-cache-e2e");
export const E2E_SETUP_TOKEN = "e2e-setup-code-1234";
export const E2E_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

export default defineConfig({
  testDir: "./e2e",
  // Outside the app folder: the dev server watches apps/web, and new files there trigger
  // a Fast Refresh rebuild that resets the page in the middle of a test.
  outputDir: join(tmpdir(), "nexi-playwright-results"),
  fullyParallel: false,
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "app", testIgnore: /auth.spec.ts/, use: { ...devices["Desktop Chrome"], storageState: OWNER_STATE } },
    // Auth tests wipe the owner, so they run after everything else, signed out.
    { name: "auth", testMatch: /auth\.spec\.ts/, dependencies: ["app"], use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // Production build: matches the VPS and has no dev hot-reload that resets pages mid-test.
    command: `pnpm next build && pnpm next start --port ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 400_000,
    env: {
      NEXT_DIST_DIR: ".next-e2e",
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e",
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      ELEVENLABS_BASE_URL: "http://127.0.0.1:3199",
      ELEVENLABS_API_KEY: "test-elevenlabs-key",
      VOICE_CACHE_DIR: E2E_VOICE_CACHE,
      NEXI_SETUP_TOKEN: E2E_SETUP_TOKEN,
      GITHUB_API_URL: "http://127.0.0.1:3199/github",
      VERCEL_API_URL: "http://127.0.0.1:3199/vercel",
      NETLIFY_API_URL: "http://127.0.0.1:3199/netlify",
      NEXI_ENCRYPTION_KEY: E2E_ENCRYPTION_KEY,
      GOOGLE_CLIENT_ID: "e2e-google-client",
      GOOGLE_CLIENT_SECRET: "e2e-google-secret",
      GOOGLE_AUTH_URL: "http://127.0.0.1:3199/google/auth",
      GOOGLE_TOKEN_URL: "http://127.0.0.1:3199/google/token",
      YOUTUBE_API_URL: "http://127.0.0.1:3199/yt",
      VAPID_PUBLIC_KEY: vapid.getPublicKey().toString("base64url"),
      VAPID_PRIVATE_KEY: vapid.getPrivateKey().toString("base64url"),
    },
  },
});
