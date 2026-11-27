import Link from "next/link";
import { redirect } from "next/navigation";
import { ThemeToggle } from "@/components/theme";
import { getSession } from "@/lib/session";

// Every dashboard page is private and per-session, so the auth check blocks rendering on purpose.
export const instant = false;

const NAV = [
  { href: "/", label: "Home" },
  { href: "/clients", label: "Clients" },
  { href: "/calendar", label: "Calendar" },
  { href: "/settings", label: "Settings" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.twoFactorVerified) redirect("/setup");
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-[var(--background)] dark:border-neutral-800">
        <nav aria-label="Main" className="mx-auto flex max-w-5xl items-center gap-1 overflow-x-auto px-4 py-2">
          <span className="mr-3 font-semibold">Nexi</span>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-md px-2 py-1 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900">
              {n.label}
            </Link>
          ))}
          <span className="ml-auto">
            <ThemeToggle />
          </span>
        </nav>
      </header>
      <div className="flex-1">{children}</div>
    </div>
  );
}
