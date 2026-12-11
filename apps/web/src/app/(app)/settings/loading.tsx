import { Bone } from "@/components/skeleton";
import { CANVAS } from "@/components/page-header";

/** Settings' shape: the section list on the left, section cards on the canvas. */
export default function Loading() {
  return (
    <main aria-busy="true" className={CANVAS}>
      <span className="sr-only" role="status">
        Loading settings
      </span>
      <div className="mx-auto grid w-full max-w-7xl gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="hidden space-y-2 lg:block">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Bone key={i} className="h-11 w-full rounded-md" />
          ))}
        </div>
        <div className="space-y-8">
          {[0, 1, 2].map((i) => (
            <Bone key={i} className="h-40 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </main>
  );
}
