import { day, OWNER_TZ, upcomingDeadlines } from "@/lib/crm-data";

export default async function CalendarPage() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const items = await upcomingDeadlines(startOfToday);
  const byDay = new Map<string, typeof items>();
  for (const it of items) {
    const key = day(it.at, OWNER_TZ);
    byDay.set(key, [...(byDay.get(key) ?? []), it]);
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Calendar</h1>
      {items.length === 0 ? (
        <p className="text-sm opacity-60">No upcoming deadlines.</p>
      ) : (
        [...byDay.entries()].map(([d, list]) => (
          <section key={d} className="space-y-1">
            <h2 className="text-sm font-medium opacity-70">{d}</h2>
            <ul className="space-y-1">
              {list.map((it, i) => (
                <li key={i} className="rounded-md border border-neutral-200 px-3 py-2 text-sm dark:border-neutral-800">
                  <span className="mr-2 text-xs uppercase opacity-60">{it.kind}</span>
                  {it.kind === "task" ? (
                    <>
                      {it.title}
                      {it.clientName && <span className="opacity-60"> · {it.clientName}</span>}
                    </>
                  ) : (
                    it.title
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
