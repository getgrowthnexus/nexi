import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";

export type NexiSession = { user: { id: string; email: string; name: string }; twoFactorVerified: boolean };

/**
 * Better Auth only issues a session after the TOTP step when 2FA is enabled,
 * so a session whose user has 2FA enabled is a fully verified session.
 */
export async function getSession(): Promise<NexiSession | null> {
  // Read request headers first: it marks the route dynamic before any DB access.
  const h = await headers();
  const s = await getAuth().api.getSession({ headers: h });
  if (!s) return null;
  return {
    user: { id: s.user.id, email: s.user.email, name: s.user.name },
    twoFactorVerified: Boolean((s.user as { twoFactorEnabled?: boolean | null }).twoFactorEnabled),
  };
}

/**
 * Every dashboard page calls this before loading any data. Layout checks alone are not enough:
 * Next.js renders the page alongside the layout, so the page must refuse on its own.
 */
export const requireOwner = cache(async (): Promise<NexiSession> => {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.twoFactorVerified) redirect("/setup");
  return session;
});
