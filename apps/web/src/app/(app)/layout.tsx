import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

// Every dashboard page is private and per-session, so the auth check blocks rendering on purpose.
export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.twoFactorVerified) redirect("/setup");
  return <>{children}</>;
}
