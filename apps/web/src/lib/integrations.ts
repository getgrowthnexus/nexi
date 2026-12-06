import "server-only";
import { asc, inArray } from "drizzle-orm";
import { getDb, integrations } from "@nexi/db";

export const INTEGRATION_KINDS = ["github", "vercel", "netlify"] as const;
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number];
export type IntegrationView = { id: number; kind: IntegrationKind; label: string; login: string | null; last4: string };

const base = {
  github: () => process.env.GITHUB_API_URL ?? "https://api.github.com",
  vercel: () => process.env.VERCEL_API_URL ?? "https://api.vercel.com",
  netlify: () => process.env.NETLIFY_API_URL ?? "https://api.netlify.com",
};

/**
 * Asks the provider who the token belongs to. Returns the login, or null when the provider rejects
 * the token (401/403). Other failures throw, so a provider outage is not reported as a bad token.
 */
export async function verifyToken(kind: IntegrationKind, token: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const path = { github: "/user", vercel: "/v2/user", netlify: "/api/v1/user" }[kind];
  const res = await fetchImpl(`${base[kind]()}${path}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json", "user-agent": "nexi" },
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) throw new Error(`${kind} answered ${res.status}`);
  const j = (await res.json()) as Record<string, unknown>;
  if (kind === "github") return String(j.login ?? "");
  if (kind === "vercel") return String((j.user as { username?: string } | undefined)?.username ?? "");
  return String(j.slug ?? j.full_name ?? "");
}

/** Connected accounts as the browser may see them: never the token. */
export async function listIntegrations(): Promise<IntegrationView[]> {
  const rows = await getDb()
    .select({ id: integrations.id, kind: integrations.kind, label: integrations.label, login: integrations.login, last4: integrations.last4 })
    .from(integrations)
    .where(inArray(integrations.kind, [...INTEGRATION_KINDS])) // the YouTube login is shown in Studio
    .orderBy(asc(integrations.id));
  return rows.map((r) => ({ ...r, kind: r.kind as IntegrationKind }));
}
