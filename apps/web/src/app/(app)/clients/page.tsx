import Link from "next/link";
import { listClients } from "@/lib/crm-data";

export default async function ClientsPage() {
  const rows = await listClients();
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Clients</h1>
      {rows.length === 0 ? (
        <p className="text-sm opacity-60">No clients yet. They appear here when they message you on WhatsApp.</p>
      ) : (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 p-3">
              <Link href={`/clients/${c.id}`} className="font-medium hover:underline">
                {c.name}
              </Link>
              <span className="text-xs opacity-60">
                {c.activeProjects} active {c.activeProjects === 1 ? "project" : "projects"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
