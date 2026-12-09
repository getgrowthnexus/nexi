import { CANVAS } from "./page-header";

/** Loading placeholders that match the real layouts, so nothing jumps when data arrives. */
export function Bone({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`nexi-skeleton block ${className}`} />;
}

/** Home's shape: heading, the KPI row, then the card with the conversation and the decisions column. */
export function HomeSkeleton() {
  return (
    <main className={`flex h-[calc(100dvh-60px-72px)] min-h-[560px] flex-col gap-6 ${CANVAS} md:h-[calc(100dvh-60px)] md:min-h-[640px]`} aria-busy="true">
      <span className="sr-only" role="status">
        Loading your dashboard
      </span>
      <div>
        <Bone className="h-3 w-32" />
        <Bone className="mt-3 h-7 w-72" />
        <Bone className="mt-3 h-3.5 w-96 max-w-full" />
      </div>
      <div className="hidden grid-cols-2 gap-4 sm:grid lg:grid-cols-4 lg:gap-6">
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="h-[134px] rounded-lg" />
        ))}
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-paper">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-14 items-center gap-3 border-b border-line bg-cream px-5">
            <Bone className="h-8 w-8 rounded-full" />
            <Bone className="h-3.5 w-24" />
          </div>
          <div className="flex-1 space-y-3 p-6">
            <Bone className="h-3 w-28" />
            <Bone className="h-3.5 w-full" />
            <Bone className="h-3.5 w-4/5" />
            <Bone className="h-3.5 w-3/5" />
          </div>
          <div className="border-t border-line p-4">
            <Bone className="h-[88px] w-full rounded-lg" />
          </div>
        </div>
        <div className="hidden w-[440px] flex-col border-l border-line xl:flex">
          <div className="flex h-14 items-center border-b border-line bg-cream px-5">
            <Bone className="h-3.5 w-28" />
          </div>
          <div className="space-y-3 p-5">
            <Bone className="h-6 w-48" />
            <Bone className="h-24 w-full rounded-md" />
            <Bone className="h-9 w-64 rounded-md" />
          </div>
        </div>
      </div>
    </main>
  );
}

/** The shape of every PageFrame page: toolbar, optional side panes, rows in the middle. */
export function FrameSkeleton({ label, left = false, right = false }: { label: string; left?: boolean; right?: boolean }) {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => (
      <div key={i} className="flex items-center gap-3 py-3">
        <Bone className="h-8 w-8" />
        <div className="flex-1 space-y-2">
          <Bone className={`h-3.5 ${i % 2 ? "w-1/2" : "w-2/3"}`} />
          <Bone className="h-3 w-1/3" />
        </div>
      </div>
    ));
  return (
    <main aria-busy="true" className={`flex flex-col gap-6 ${CANVAS} md:h-[calc(100dvh-60px)]`}>
      <span className="sr-only" role="status">
        {label}
      </span>
      <div className="flex h-10 shrink-0 items-center gap-3">
        <Bone className="h-10 w-56 rounded-lg" />
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-paper">
        {left && <div className="hidden w-[280px] shrink-0 space-y-1 border-r border-line p-4 md:block">{rows(4)}</div>}
        <div className="min-w-0 flex-1 px-6 py-2">{rows(7)}</div>
        {right && <div className="hidden w-[340px] shrink-0 border-l border-line p-4 lg:block">{rows(3)}</div>}
      </div>
    </main>
  );
}
