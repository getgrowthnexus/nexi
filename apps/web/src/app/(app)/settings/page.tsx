import { requireOwner } from "@/lib/session";
import { Monitor, Settings } from "lucide-react";
import { AgentAvatar } from "@/components/agent-avatar";
import { SectionTitle } from "@/components/brand";
import { PageHeader, Panel } from "@/components/page-header";
import { SettingsForm } from "@/components/settings-form";
import { AppearanceSettings } from "@/components/appearance";
import { VoiceSettings } from "@/components/voice-settings";
import { PushSettings } from "@/components/push-settings";
import { IntegrationsSettings } from "@/components/integrations-settings";
import { listIntegrations } from "@/lib/integrations";
import { voicePrefs } from "@/lib/voice/service";
import { liveStatus } from "@/lib/home-data";
import { getSettingsView } from "@/lib/settings-data";
import { timezoneOptions } from "@/lib/timezones";

export default async function SettingsPage() {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  const [values, status, voice, accounts] = await Promise.all([getSettingsView(), liveStatus(), voicePrefs(), listIntegrations()]);
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: values.timezone, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <PageHeader icon={Settings} title="Settings" />
      <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-12">
        <section aria-labelledby="appearance">
          <SectionTitle id="appearance">Appearance</SectionTitle>
          <Panel>
            <AppearanceSettings />
          </Panel>
        </section>
        <section aria-labelledby="general">
          <SectionTitle id="general">General</SectionTitle>
          <Panel>
            <SettingsForm initial={values} timezones={timezoneOptions()} />
          </Panel>
        </section>
        <VoiceSettings initialVoices={voice.agentVoices} />
        <PushSettings publicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
        <IntegrationsSettings initial={accounts} />
        </div>
        <section aria-labelledby="accounts">
          <SectionTitle id="accounts">Connections</SectionTitle>
          <Panel className="space-y-4 text-[14px]">
            {(
              [
                ["general", "manager", "General Claude account", "Nexi, Zen, Dona, Betsy"],
                ["coding", "coding", "Coding Claude account", "Alice (phase 2)"],
              ] as const
            ).map(([acct, agent, label, who]) => (
              <div key={acct} className="flex items-center gap-3">
                <AgentAvatar id={agent} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{label}</p>
                  <p className="text-[12px] text-ink-soft">{who}</p>
                </div>
                <span className={`text-[12px] font-semibold ${status.pausedUntil[acct] ? "text-warn" : "text-ok"}`}>
                  {status.pausedUntil[acct] ? `Paused until ${when(status.pausedUntil[acct]!)}` : "Running"}
                </span>
              </div>
            ))}
            <div className="flex items-center gap-3 border-t border-line pt-4">
              <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-sand text-ink-soft">
                <Monitor size={17} aria-hidden="true" />
              </span>
              <p className="flex-1 font-semibold">PC bridge</p>
              <span className={`text-[12px] font-semibold ${status.bridgeOnline ? "text-ok" : "text-warn"}`}>{status.bridgeOnline ? "Online" : "Offline"}</span>
            </div>
          </Panel>
        </section>
      </div>
    </main>
  );
}

