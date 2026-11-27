import { SettingsForm } from "@/components/settings-form";
import { liveStatus } from "@/lib/home-data";
import { getSettingsView } from "@/lib/settings-data";

export default async function SettingsPage() {
  const [values, status] = await Promise.all([getSettingsView(), liveStatus()]);
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <SettingsForm initial={values} />
      <section aria-labelledby="accounts" className="space-y-2 text-sm">
        <h2 id="accounts" className="text-lg font-medium">Claude accounts</h2>
        <ul className="space-y-1">
          {(["general", "coding"] as const).map((a) => (
            <li key={a}>
              <span className="font-medium capitalize">{a}</span>:{" "}
              {status.pausedUntil[a] ? `paused until ${new Date(status.pausedUntil[a]!).toLocaleString("en-GB", { timeZone: values.timezone })}` : "running"}
            </li>
          ))}
          <li>
            <span className="font-medium">PC bridge</span>: {status.bridgeOnline ? "online" : "offline"}
          </li>
        </ul>
      </section>
    </main>
  );
}
