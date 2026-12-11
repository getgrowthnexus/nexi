import { connection } from "next/server";
import { requireOwner } from "@/lib/session";
import { Empty, PageFrame } from "@/components/page-header";
import { Sprout } from "@/components/illustrations";
import { OrderStage, STAGE_LABEL, type Stage } from "@/components/order-stage";
import { loadOrders, type OrderRow } from "@/lib/orders-data";
import { day, money } from "@/lib/crm-data";
import { ownerTimezone } from "@/lib/owner-timezone";

const BOARD: Stage[] = ["inquiry", "quoted", "in_progress", "review", "delivered"];
type Show = "board" | "lost";

function OrderCard({ o, tz }: { o: OrderRow; tz: string }) {
  const contact = [o.contactEmail, o.contactPhone].filter(Boolean).join(" · ");
  return (
    <li className="rounded-lg border border-line bg-cream p-3">
      <p className="text-[14px] font-semibold leading-snug text-ink">{o.title}</p>
      <p className="mt-1 text-[12px] text-ink-soft">
        {o.clientName ?? o.contactName ?? "No name"}
        {contact && !o.clientName ? ` · ${contact}` : ""}
      </p>
      {o.message && <p className="mt-2 line-clamp-3 text-[12px] text-ink-soft">{o.message}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded-sm bg-sand px-1.5 py-0.5 font-medium capitalize text-ink-soft">{o.source}</span>
        {o.price && <span className="rounded-sm bg-ok-tint px-1.5 py-0.5 font-semibold tabular-nums text-ok">{money(o.price, o.currency)}</span>}
        <span className="text-ink-soft">{day(o.createdAt, tz)}</span>
      </div>
      <div className="mt-3">
        <OrderStage orderId={o.id} stage={o.stage} title={o.title} />
      </div>
    </li>
  );
}

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const show: Show = (await searchParams).show === "lost" ? "lost" : "board";
  const [all, tz] = await Promise.all([loadOrders(), ownerTimezone()]);
  const open = all.filter((o) => o.stage !== "lost");
  const lost = all.filter((o) => o.stage === "lost");

  return (
    <PageFrame
      title="Orders"
      tabs={[
        { href: "/orders", label: "Board", active: show === "board", count: open.length },
        { href: "/orders?show=lost", label: "Lost", active: show === "lost", count: lost.length },
      ]}
    >
      <section aria-label="Orders" className="nexi-noscroll min-w-0 flex-1 overflow-x-auto md:overflow-y-auto">
        {all.length === 0 ? (
          <div className="p-6">
            <Empty art={<Sprout size={60} />}>No orders yet. New enquiries from getgrowthnexus.com land here as Inquiry.</Empty>
          </div>
        ) : show === "lost" ? (
          <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
            {lost.length ? lost.map((o) => <OrderCard key={o.id} o={o} tz={tz} />) : <p className="text-[13px] text-ink-soft">No lost orders.</p>}
          </ul>
        ) : (
          <div className="grid min-w-[960px] grid-cols-5 gap-3 p-4 sm:p-6">
            {BOARD.map((stage) => {
              const items = open.filter((o) => o.stage === stage);
              return (
                <section key={stage} aria-label={STAGE_LABEL[stage]} className="flex min-w-0 flex-col rounded-xl border border-line bg-sand/40 p-3">
                  <h2 className="mb-3 flex items-center justify-between text-[13px] font-semibold text-ink">
                    {STAGE_LABEL[stage]}
                    <span className="rounded-sm bg-sand px-1 text-[11px] tabular-nums text-ink-soft">{items.length}</span>
                  </h2>
                  {items.length ? (
                    <ul className="flex flex-col gap-2">
                      {items.map((o) => (
                        <OrderCard key={o.id} o={o} tz={tz} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[12px] text-ink-soft">Nothing here.</p>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </section>
    </PageFrame>
  );
}
