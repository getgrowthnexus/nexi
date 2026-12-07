import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";

export type NexiSession = { user: { id: string; email: string; name: string } };

/** The signed-in owner (email and password; 2FA was removed at the owner's request, 2026-12-07). */
export async function getSession(): Promise<NexiSession | null> {
  // Read request headers first: it marks the route dynamic before any DB access.
  const h = await headers();
  const s = await getAuth().api.getSession({ headers: h });
  if (!s) return null;
  return { user: { id: s.user.id, email: s.user.email, name: s.user.name } };
}

/**
 * Every dashboard page calls this before loading any data. Layout checks alone are not enough:
 * Next.js renders the page alongside the layout, so the page must refuse on its own.
 */
export const requireOwner = cache(async (): Promise<NexiSession> => {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
});
