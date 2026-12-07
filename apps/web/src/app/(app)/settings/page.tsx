import { requireOwner } from "@/lib/session";
import { Monitor } from "lucide-react";
import { AgentAvatar } from "@/components/agent-avatar";
import { SectionTitle } from "@/components/brand";
import { PageFrame, Pane, Panel } from "@/components/page-header";
import { SettingsNav } from "@/components/settings-nav";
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
  const sections = [
    { id: "appearance", label: "Appearance", hint: "Theme and accent" },
    { id: "general", label: "General", hint: "Time zone, replies, quiet hours" },
    { id: "voices-heading", label: "Voices", hint: "ElevenLabs voices" },
    { id: "push-heading", label: "Phone alerts", hint: "Notifications" },
    { id: "integrations-heading", label: "Connected accounts", hint: "GitHub, Vercel, Netlify" },
    { id: "accounts", label: "Connections", hint: "Claude logins and PC" },
  ];
  const running = (["general", "coding"] as const).filter((a) => !status.pausedUntil[a]).length;
  return (
    <PageFrame
      title="Settings"
      actions={
        <span className="hidden items-center gap-2 text-[12px] text-ink-soft sm:flex">
          <span className={`h-2 w-2 rounded-full ${running === 2 && status.bridgeOnline ? "bg-ok" : "bg-warn"}`} aria-hidden="true" />
          {running}/2 Claude logins running, PC {status.bridgeOnline ? "online" : "offline"}
        </span>
      }
    >
      <Pane side="left" label="Sections" className="hidden p-4 md:block">
        <SettingsNav sections={sections} />
      </Pane>
      <Pane label="Settings">
        <div className="nexi-settings mx-auto max-w-5xl px-4 py-8 sm:px-8">
          <section aria-labelledby="appearance">
            <SectionTitle id="appearance" hint="Light or dark, and the accent colour.">Appearance</SectionTitle>
            <Panel>
              <AppearanceSettings />
            </Panel>
          </section>
          <section aria-labelledby="general">
            <SectionTitle id="general" hint="How Nexi works for you day to day.">General</SectionTitle>
            <Panel>
              <SettingsForm initial={values} timezones={timezoneOptions()} />
            </Panel>
          </section>
          <VoiceSettings initialVoices={voice.agentVoices} />
          <PushSettings publicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
          <IntegrationsSettings initial={accounts} />
          <section aria-labelledby="accounts">
            <SectionTitle id="accounts" hint="The two Claude logins the team runs on, and the PC bridge.">Connections</SectionTitle>
            <ul className="divide-y divide-line rounded-lg border border-line bg-paper text-[14px]">
              {(
                [
                  ["general", "manager", "General Claude account", "Nexi, Zen, Dona, Betsy, and coding on the PC"],
                  ["coding", "coding", "Coding Claude account", "Mahi on the server"],
                ] as const
              ).map(([acct, agent, label, who]) => (
                <li key={acct} className="flex items-center gap-3 px-4 py-3">
                  <AgentAvatar id={agent} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{label}</p>
                    <p className="text-[12px] text-ink-soft">{who}</p>
                  </div>
                  <span className={`inline-flex items-center gap-2 rounded-sm px-2 py-0.5 text-[12px] font-semibold ${status.pausedUntil[acct] ? "bg-warn-tint text-warn" : "bg-ok-tint text-ok"}`}>
                    {status.pausedUntil[acct] ? `Paused until ${when(status.pausedUntil[acct]!)}` : "Running"}
                  </span>
                </li>
              ))}
              <li className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-sand text-ink-soft">
                  <Monitor size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">PC bridge</p>
                  <p className="text-[12px] text-ink-soft">Coding and local folders on your Windows PC</p>
                </div>
                <span className={`rounded-sm px-2 py-0.5 text-[12px] font-semibold ${status.bridgeOnline ? "bg-ok-tint text-ok" : "bg-warn-tint text-warn"}`}>{status.bridgeOnline ? "Online" : "Offline"}</span>
              </li>
            </ul>
          </section>
        </div>
      </Pane>
    </PageFrame>
  );
}
