import { requireOwner } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, CheckCircle2, Circle, CircleDot, Paperclip } from "lucide-react";
import { AgentAvatar } from "@/components/agent-avatar";
import { SectionTitle } from "@/components/brand";
import { ClientControls } from "@/components/client-controls";
import { InvoiceActions } from "@/components/invoice-actions";
import { ClientBadge, Empty, Panel } from "@/components/page-header";
import { clientDetail, day, money } from "@/lib/crm-data";
import { ownerTimezone } from "@/lib/owner-timezone";

const STATUS_STYLE = {
  draft: "bg-sand text-ink-soft",
  sent: "bg-warn-tint text-warn",
  paid: "bg-ok-tint text-ok",
} as const;

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const { id } = await params;
  const [data, tz] = await Promise.all([clientDetail(Number(id)), ownerTimezone()]);
  if (!data) notFound();
  const { client, projects, tasks, files, invoices, chat, pendingApprovals, activeSnoozeUntil } = data;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <Link href="/clients" className="mb-4 inline-flex items-center gap-2 text-[13px] font-semibold text-ink-soft hover:text-ink">
        <ArrowLeft size={15} aria-hidden="true" /> Clients
      </Link>
      <header className="mb-8 flex items-center gap-4">
        <ClientBadge name={client.name} size={56} />
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.045em] sm:text-[32px]">{client.name}</h1>
          {client.notes && <p className="text-[15px] text-ink-soft">{client.notes}</p>}
        </div>
      </header>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-12">
          <section aria-labelledby="controls">
            <SectionTitle id="controls">Automation</SectionTitle>
            <Panel>
              <ClientControls clientId={client.id} monitorOnly={client.monitorOnly} snoozedUntil={activeSnoozeUntil?.toISOString() ?? null} pendingApprovals={pendingApprovals} />
            </Panel>
          </section>

          <section aria-labelledby="projects">
            <SectionTitle id="projects">Projects and tasks</SectionTitle>
            {projects.length === 0 && <Empty>No projects yet. New requests from this client become tasks here.</Empty>}
            <div className="space-y-4">
              {projects.map((p) => (
                <Panel key={p.id}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-[16px] font-semibold tracking-[-0.01em]">{p.title}</p>
                    <span className="rounded-full bg-sand px-3 py-1 text-[12px] font-semibold capitalize text-ink-soft">{p.status}</span>
                  </div>
                  <ul className="space-y-1">
                    {tasks
                      .filter((t) => t.projectId === p.id)
                      .map((t) => {
                        const Icon = t.status === "done" ? CheckCircle2 : t.status === "doing" ? CircleDot : Circle;
                        return (
                          <li key={t.id} className="flex items-center gap-3 rounded-md px-1 py-2">
                            <Icon size={18} aria-hidden="true" className={t.status === "done" ? "text-ok" : t.status === "doing" ? "text-rust" : "text-ink-soft"} />
                            <span className={`flex-1 text-[14px] ${t.status === "done" ? "text-ink-soft line-through" : ""}`}>{t.title}</span>
                            {t.dueAt && <span className="text-[12px] font-semibold text-ink-soft">{day(t.dueAt, tz)}</span>}
                          </li>
                        );
                      })}
                  </ul>
                </Panel>
              ))}
            </div>
          </section>

          <section aria-labelledby="invoices">
            <SectionTitle id="invoices">Invoices</SectionTitle>
            {invoices.length === 0 ? (
              <Empty>No invoices yet.</Empty>
            ) : (
              <ul className="overflow-hidden rounded-band border border-line bg-paper shadow-soft">
                {invoices.map((inv, i) => (
                  <li key={inv.id} className={`flex flex-wrap items-center gap-3 px-4 py-4 ${i > 0 ? "border-t border-line" : ""}`}>
                    <span className="text-[17px] font-semibold tracking-[-0.02em]">{money(inv.amount, inv.currency)}</span>
                    <span className={`rounded-full px-3 py-1 text-[12px] font-semibold capitalize ${STATUS_STYLE[inv.status]}`}>{inv.status}</span>
                    {inv.dueAt && <span className="text-[13px] text-ink-soft">due {day(inv.dueAt, tz)}</span>}
                    <span className="ml-auto">
                      <InvoiceActions invoiceId={inv.id} status={inv.status} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[12px] text-ink-soft">Invoice changes always wait for your approval on Home.</p>
          </section>

          <section aria-labelledby="files">
            <SectionTitle id="files">Files</SectionTitle>
            {files.length === 0 ? (
              <Empty>No files yet.</Empty>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {files.map((f) => (
                  <li key={f.id}>
                    <a href={f.url} target="_blank" rel="noreferrer" className="nexi-lift flex items-center gap-3 rounded-lg border border-line bg-paper p-3">
                      <span className="grid h-9 w-9 place-items-center rounded-md bg-sand text-rust">
                        <Paperclip size={17} aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-semibold">{f.title}</span>
                        <span className="block text-[12px] text-ink-soft">{f.sentAt ? `Sent ${day(f.sentAt, tz)}` : "Not sent yet"}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside aria-labelledby="chat">
          <SectionTitle id="chat">WhatsApp</SectionTitle>
          <Panel className="p-0 sm:p-0">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-[12px] text-ink-soft">
              <AgentAvatar id="whatsapp-client" size={24} />
              Zen reads this chat and drafts replies with Dona.
            </div>
            {chat.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-ink-soft">No messages yet.</p>
            ) : (
              <ol className="space-y-3 px-4 py-4">
                {chat.map((m) => (
                  <li
                    key={m.id}
                    className={`max-w-[88%] whitespace-pre-wrap rounded-lg px-3 py-2 text-[14px] leading-6 ${
                      m.direction === "out" ? "ml-auto rounded-br-sm bg-ink text-cream" : "rounded-bl-sm bg-sand"
                    }`}
                  >
                    {m.body}
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </aside>
      </div>
    </main>
  );
}

