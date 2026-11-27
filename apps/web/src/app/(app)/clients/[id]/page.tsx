import { notFound } from "next/navigation";
import { InvoiceActions } from "@/components/invoice-actions";
import { clientDetail, day, money } from "@/lib/crm-data";

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const data = await clientDetail(Number(id));
  if (!data) notFound();
  const { client, projects, tasks, files, invoices, chat } = data;

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <header>
        <h1 className="text-2xl font-semibold">{client.name}</h1>
        {client.notes && <p className="mt-1 text-sm opacity-70">{client.notes}</p>}
      </header>

      <section aria-labelledby="chat" className="space-y-2">
        <h2 id="chat" className="text-lg font-medium">Recent chat</h2>
        {chat.length === 0 ? (
          <p className="text-sm opacity-60">No messages yet.</p>
        ) : (
          <ol className="space-y-1 text-sm">
            {chat.map((m) => (
              <li key={m.id} className={m.direction === "out" ? "opacity-70" : ""}>
                <span className="mr-2 text-xs opacity-60">{m.direction === "in" ? client.name : "You"}:</span>
                {m.body}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="projects" className="space-y-3">
        <h2 id="projects" className="text-lg font-medium">Projects and tasks</h2>
        {projects.length === 0 && <p className="text-sm opacity-60">No projects yet.</p>}
        {projects.map((p) => (
          <div key={p.id} className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
            <p className="font-medium">
              {p.title} <span className="text-xs font-normal opacity-60">({p.status})</span>
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {tasks
                .filter((t) => t.projectId === p.id)
                .map((t) => (
                  <li key={t.id} className="flex justify-between gap-2">
                    <span className={t.status === "done" ? "line-through opacity-60" : ""}>{t.title}</span>
                    {t.dueAt && <span className="text-xs opacity-60">due {day(t.dueAt)}</span>}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </section>

      <section aria-labelledby="invoices" className="space-y-2">
        <h2 id="invoices" className="text-lg font-medium">Invoices</h2>
        {invoices.length === 0 ? (
          <p className="text-sm opacity-60">No invoices yet.</p>
        ) : (
          <ul className="space-y-2">
            {invoices.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-800">
                <span>
                  {money(inv.amount, inv.currency)} <span className="opacity-60">· {inv.status}</span>
                  {inv.dueAt && <span className="opacity-60"> · due {day(inv.dueAt)}</span>}
                </span>
                <InvoiceActions invoiceId={inv.id} status={inv.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="files" className="space-y-2">
        <h2 id="files" className="text-lg font-medium">Files</h2>
        {files.length === 0 ? (
          <p className="text-sm opacity-60">No files yet.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {files.map((f) => (
              <li key={f.id}>
                <a href={f.url} target="_blank" rel="noreferrer" className="underline">
                  {f.title}
                </a>
                {f.sentAt ? <span className="opacity-60"> · sent {day(f.sentAt)}</span> : <span className="opacity-60"> · not sent</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
