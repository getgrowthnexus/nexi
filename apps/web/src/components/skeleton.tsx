/** Loading placeholders that match the real layouts, so nothing jumps when data arrives. */
export function Bone({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`nexi-skeleton block ${className}`} />;
}

function PanelBones({ rows = 3, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`rounded-band border border-line bg-paper p-6 ${className}`}>
      <Bone className="h-4 w-1/3" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <Bone key={i} className={`h-3.5 ${i % 2 ? "w-4/5" : "w-full"}`} />
        ))}
      </div>
    </div>
  );
}

function Title() {
  return (
    <div className="mb-3">
      <Bone className="mb-2 h-[3px] w-6" />
      <Bone className="h-4 w-36" />
    </div>
  );
}

export function LoadingFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8" aria-busy="true">
      <span className="sr-only" role="status">
        {label}
      </span>
      {children}
    </main>
  );
}

export function HomeSkeleton() {
  return (
    <LoadingFrame label="Loading your dashboard">
      <Bone className="h-36 w-full rounded-band" />
      <div className="mt-6 flex gap-3 overflow-hidden rounded-band border border-line bg-paper p-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex min-w-[168px] items-center gap-3 rounded-lg bg-cream px-3 py-3">
            <Bone className="h-[38px] w-[38px] rounded-full" />
            <div className="flex-1 space-y-2">
              <Bone className="h-3 w-14" />
              <Bone className="h-2.5 w-20" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Title />
          <PanelBones rows={3} className="!bg-blush" />
          <PanelBones rows={4} />
        </div>
        <div>
          <Title />
          <PanelBones rows={6} />
        </div>
      </div>
    </LoadingFrame>
  );
}

export function ListSkeleton({ label }: { label: string }) {
  return (
    <LoadingFrame label={label}>
      <Bone className="mb-2 h-8 w-48" />
      <Bone className="mb-6 h-4 w-72" />
      <div className="overflow-hidden rounded-band border border-line bg-paper">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={`flex items-center gap-4 px-4 py-4 ${i ? "border-t border-line" : ""}`}>
            <Bone className="h-[42px] w-[42px]" />
            <div className="flex-1 space-y-2">
              <Bone className="h-3.5 w-40" />
              <Bone className="h-3 w-56" />
            </div>
          </div>
        ))}
      </div>
    </LoadingFrame>
  );
}

export function DetailSkeleton() {
  return (
    <LoadingFrame label="Loading client">
      <div className="mb-6 flex items-center gap-4">
        <Bone className="h-14 w-14" />
        <div className="space-y-2">
          <Bone className="h-7 w-56" />
          <Bone className="h-4 w-40" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Title />
          <PanelBones rows={3} />
          <Title />
          <PanelBones rows={1} />
        </div>
        <div>
          <Title />
          <PanelBones rows={5} />
        </div>
      </div>
    </LoadingFrame>
  );
}

export function AgendaSkeleton() {
  return (
    <LoadingFrame label="Loading calendar">
      <Bone className="mb-6 h-8 w-44" />
      <div className="space-y-4">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="grid grid-cols-[64px_1fr] gap-4">
            <Bone className="h-[68px] w-16 rounded-lg" />
            <div className="space-y-2">
              <Bone className="h-3 w-28" />
              <Bone className="h-12 w-full rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </LoadingFrame>
  );
}
