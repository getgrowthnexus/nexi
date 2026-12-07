import { requireOwner } from "@/lib/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CheckCircle2, Circle, CircleDot, Paperclip } from "lucide-react";
import { AgentAvatar } from "@/components/agent-avatar";
import { SectionTitle } from "@/components/brand";
import { ClientControls } from "@/components/client-controls";
import { InvoiceActions } from "@/components/invoice-actions";
import { ClientBadge, Empty, PageFrame, Pane } from "@/components/page-header";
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

  const openTasks = tasks.filter((t) => t.status !== "done").length;
  const unpaid = invoices.filter((i) => i.status !== "paid");
  const currencies = [...new Set(unpaid.map((i) => i.currency))];
  const unpaidText =
    unpaid.length === 0 ? "0" : currencies.length === 1 ? `${unpaid.reduce((n, i) => n + Number(i.amount), 0).toLocaleString("en")} ${currencies[0]}` : `${unpaid.length} invoices`;
  const stats = [
    ["Active projects", String(projects.filter((p) => p.status === "active").length)],
    ["Open tasks", String(openTasks)],
    ["Unpaid", unpaidText],
    ["Files", String(files.length)],
  ] as const;

  return (
    <PageFrame
      title={client.name}
      back={{ href: "/clients", label: "Back to clients" }}
      lead={<ClientBadge name={client.name} size={32} />}
      actions={
        pendingApprovals > 0 ? (
          <Link href="/" className="inline-flex h-8 items-center gap-2 rounded-md bg-rust px-3 text-[13px] font-semibold text-on-rust hover:bg-rust-hover">
            {pendingApprovals} {pendingApprovals === 1 ? "reply waits" : "replies wait"} on Home
          </Link>
        ) : client.notes ? (
          <span className="hidden max-w-[40ch] truncate text-[12px] text-ink-soft lg:block">{client.notes}</span>
        ) : undefined
      }
    >
      <Pane label="Work">
        <dl className="grid grid-cols-2 border-b border-line sm:grid-cols-4">
          {stats.map(([k, v], i) => (
            <div key={k} className={`px-6 py-4 ${i > 0 ? "sm:border-l sm:border-line" : ""} ${i % 2 ? "border-l border-line sm:border-l" : ""}`}>
              <dt className="text-[12px] text-ink-soft">{k}</dt>
              <dd className="nexi-display mt-1 text-[28px] leading-none tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="space-y-8 p-6">
          <section aria-labelledby="projects">
            <SectionTitle id="projects">Projects and tasks</SectionTitle>
            {projects.length === 0 && <Empty>No projects yet. New requests from this client become tasks here.</Empty>}
            <div className="grid gap-4 xl:grid-cols-2">
              {projects.map((p) => {
                const pt = tasks.filter((t) => t.projectId === p.id);
                const done = pt.filter((t) => t.status === "done").length;
                return (
                  <article key={p.id} className="rounded-lg border border-line bg-paper">
                    <header className="flex items-center gap-3 border-b border-line px-4 py-3">
                      <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{p.title}</p>
                      <span className="text-[12px] tabular-nums text-ink-soft">
                        {done}/{pt.length}
                      </span>
                      <span className="rounded-sm bg-sand px-2 py-0.5 text-[11px] font-semibold capitalize text-ink-soft">{p.status}</span>
                    </header>
                    <div aria-hidden="true" className="h-[2px] bg-sand">
                      <div className="h-full bg-ok" style={{ width: pt.length ? `${(done / pt.length) * 100}%` : "0%" }} />
                    </div>
                    <ul className="p-2">
                      {pt.length === 0 && <li className="px-2 py-2 text-[13px] text-ink-soft">No tasks yet.</li>}
                      {pt.map((t) => {
                        const Icon = t.status === "done" ? CheckCircle2 : t.status === "doing" ? CircleDot : Circle;
                        return (
                          <li key={t.id} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-sand/50">
                            <Icon size={16} aria-hidden="true" className={t.status === "done" ? "text-ok" : t.status === "doing" ? "text-rust-text" : "text-ink-soft"} />
                            <span className={`flex-1 text-[13px] ${t.status === "done" ? "text-ink-soft line-through" : ""}`}>{t.title}</span>
                            {t.dueAt && <span className="text-[12px] tabular-nums text-ink-soft">{day(t.dueAt, tz)}</span>}
                          </li>
                        );
                      })}
                    </ul>
                  </article>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="invoices">
            <SectionTitle id="invoices" aside={<span className="text-[12px] text-ink-soft">Changes always wait for your approval on Home.</span>}>
              Invoices
            </SectionTitle>
            {invoices.length === 0 ? (
              <Empty>No invoices yet.</Empty>
            ) : (
              <div className="overflow-hidden rounded-lg border border-line bg-paper">
                <div aria-hidden="true" className="hidden grid-cols-[1fr_100px_140px_auto] gap-4 border-b border-line px-4 py-2 text-[12px] font-medium text-ink-soft sm:grid">
                  <span>Amount</span>
                  <span>Status</span>
                  <span>Due</span>
                  <span className="text-right">Actions</span>
                </div>
                <ul>
                  {invoices.map((inv, i) => (
                    <li key={inv.id} className={`grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[1fr_100px_140px_auto] sm:gap-4 ${i > 0 ? "border-t border-line" : ""}`}>
                      <span className="text-[15px] font-semibold tabular-nums">{money(inv.amount, inv.currency)}</span>
                      <span>
                        <span className={`rounded-sm px-2 py-0.5 text-[12px] font-semibold capitalize ${STATUS_STYLE[inv.status]}`}>{inv.status}</span>
                      </span>
                      <span className="text-[13px] text-ink-soft">{inv.dueAt ? day(inv.dueAt, tz) : "No due date"}</span>
                      <span className="justify-self-end">
                        <InvoiceActions invoiceId={inv.id} status={inv.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section aria-labelledby="files">
            <SectionTitle id="files">Files</SectionTitle>
            {files.length === 0 ? (
              <Empty>No files yet.</Empty>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {files.map((f) => (
                  <li key={f.id}>
                    <a href={f.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg border border-line bg-paper p-3 hover:bg-sand/50">
                      <span className="grid h-8 w-8 place-items-center rounded-md bg-sand text-ink-soft">
                        <Paperclip size={15} aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold">{f.title}</span>
                        <span className="block text-[11px] text-ink-soft">{f.sentAt ? `Sent ${day(f.sentAt, tz)}` : "Not sent yet"}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Pane>

      <Pane side="right" label="WhatsApp" className="flex flex-col md:w-[400px]">
        <section aria-labelledby="controls" className="border-b border-line p-4">
          <SectionTitle id="controls">Automation</SectionTitle>
          <ClientControls clientId={client.id} monitorOnly={client.monitorOnly} snoozedUntil={activeSnoozeUntil?.toISOString() ?? null} pendingApprovals={pendingApprovals} />
        </section>
        <section aria-labelledby="chat" className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <AgentAvatar id="whatsapp-client" size={24} />
            <div className="min-w-0">
              <h2 id="chat" className="text-[13px] font-semibold">
                WhatsApp
              </h2>
              <p className="text-[11px] text-ink-soft">Zen reads this chat and drafts replies with Dona.</p>
            </div>
          </div>
          {chat.length === 0 ? (
            <p className="px-4 py-6 text-[13px] text-ink-soft">No messages yet.</p>
          ) : (
            <ol className="flex-1 space-y-2 px-4 py-4">
              {chat.map((m) => (
                <li
                  key={m.id}
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13px] leading-6 ${
                    m.direction === "out" ? "ml-auto rounded-br-sm bg-rust text-on-rust" : "rounded-bl-sm bg-sand"
                  }`}
                >
                  {m.body}
                </li>
              ))}
            </ol>
          )}
        </section>
      </Pane>
    </PageFrame>
  );
}
