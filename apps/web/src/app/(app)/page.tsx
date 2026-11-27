import { ApprovalCard } from "@/components/approval-card";
import { pendingApprovals } from "@/lib/queries";

export default async function Home() {
  const pending = await pendingApprovals();
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <h1 className="text-2xl font-semibold">Nexi</h1>
      <section aria-labelledby="approvals-heading" className="space-y-3">
        <h2 id="approvals-heading" className="text-lg font-medium">
          Waiting for you {pending.length > 0 && <span className="opacity-60">({pending.length})</span>}
        </h2>
        {pending.length === 0 ? (
          <p className="text-sm opacity-60">Nothing needs your approval right now.</p>
        ) : (
          pending.map((a) => <ApprovalCard key={a.id} approval={a} />)
        )}
      </section>
    </main>
  );
}
