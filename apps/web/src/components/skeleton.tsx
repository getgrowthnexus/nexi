/** Loading placeholders that match the real layouts, so nothing jumps when data arrives. */
export function Bone({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`nexi-skeleton block ${className}`} />;
}

/** Home's shape: the toolbar, the conversation column with its stats band, and the decisions column. */
export function HomeSkeleton() {
  return (
    <main className="flex h-[calc(100dvh-3.5rem-4.5rem)] overflow-hidden rounded-t-xl md:h-[calc(100dvh-4rem)] md:rounded-xl" aria-busy="true">
      <span className="sr-only" role="status">
        Loading your dashboard
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 items-center border-b border-line px-6">
          <Bone className="h-3 w-32" />
        </div>
        <div className="mx-auto w-full max-w-[800px] flex-1 px-8 pt-10">
          <div className="sm:pl-12">
            <Bone className="h-12 w-80" />
            <Bone className="mt-4 h-3.5 w-40" />
            <Bone className="mt-6 h-[70px] w-full rounded-lg" />
          </div>
          <div className="mt-10 grid grid-cols-[32px_1fr] gap-x-4">
            <Bone className="h-7 w-7 rounded-full" />
            <div className="space-y-3">
              <Bone className="h-3 w-28" />
              <Bone className="h-3.5 w-full" />
              <Bone className="h-3.5 w-4/5" />
              <Bone className="h-3.5 w-3/5" />
            </div>
          </div>
        </div>
        <div className="border-t border-line px-8 pb-4 pt-3">
          <div className="mx-auto max-w-[800px] sm:pl-12">
            <Bone className="h-[104px] w-full rounded-2xl" />
          </div>
        </div>
      </div>
      <div className="hidden w-[440px] flex-col border-l border-line bg-paper xl:flex">
        <div className="flex h-14 items-center border-b border-line px-5">
          <Bone className="h-3.5 w-28" />
        </div>
        <div className="space-y-3 p-5">
          <Bone className="h-6 w-48" />
          <Bone className="h-24 w-full rounded-md" />
          <Bone className="h-9 w-64 rounded-md" />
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
    <main aria-busy="true" className="flex flex-col rounded-t-xl md:h-[calc(100dvh-4rem)] md:overflow-hidden md:rounded-xl">
      <span className="sr-only" role="status">
        {label}
      </span>
      <div className="flex h-14 shrink-0 items-center gap-6 border-b border-line px-6">
        <Bone className="h-6 w-28" />
        <Bone className="h-3.5 w-16" />
        <Bone className="h-3.5 w-16" />
      </div>
      <div className="flex min-h-0 flex-1">
        {left && <div className="hidden w-[280px] shrink-0 space-y-1 border-r border-line p-4 md:block">{rows(4)}</div>}
        <div className="min-w-0 flex-1 px-6 py-2">{rows(7)}</div>
        {right && <div className="hidden w-[340px] shrink-0 border-l border-line p-4 lg:block">{rows(3)}</div>}
      </div>
    </main>
  );
}
