import { requireOwner } from "@/lib/session";
import { Monitor } from "lucide-react";
import { AgentAvatar } from "@/components/agent-avatar";
import { SectionTitle } from "@/components/brand";
import { CANVAS, Panel } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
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
    { id: "appearance", label: "Appearance", hint: "Light or dark" },
    { id: "general", label: "General", hint: "Time zone, replies, quiet hours" },
    { id: "voices-heading", label: "Voices", hint: "ElevenLabs voices" },
    { id: "push-heading", label: "Phone alerts", hint: "Notifications" },
    { id: "integrations-heading", label: "Connected accounts", hint: "GitHub, Vercel, Netlify" },
    { id: "accounts", label: "Connections", hint: "Claude logins and PC" },
  ];
  const running = (["general", "coding"] as const).filter((a) => !status.pausedUntil[a]).length;
  return (
    // Settings on the portal's settings layout: section cards straight on the canvas, the page scrolls; a
    // sticky list of sections on the left (wide screens) marks the one in view.
    <main className={CANVAS}>
      <div className="mx-auto grid w-full max-w-7xl gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside aria-label="Sections" className="hidden lg:block">
          <div className="sticky top-[92px] space-y-6">
            <SettingsNav sections={sections} />
            <p className="flex items-start gap-2 px-3 text-[12px] leading-5 text-ink-soft">
              <span className={`mt-[6px] h-2 w-2 shrink-0 rounded-full ${running === 2 && status.bridgeOnline ? "bg-ok" : "bg-warn"}`} aria-hidden="true" />
              {running}/2 Claude logins running, PC {status.bridgeOnline ? "online" : "offline"}
            </p>
          </div>
        </aside>
        <div className="nexi-settings min-w-0">
          <section aria-labelledby="appearance">
            <SectionTitle id="appearance" hint="Light, dark, or follow your device.">Appearance</SectionTitle>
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
                <li key={acct} className="flex items-center gap-3 px-5 py-4">
                  <AgentAvatar id={agent} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{label}</p>
                    <p className="text-[12px] text-ink-soft">{who}</p>
                  </div>
                  <StatusPill tone={status.pausedUntil[acct] ? "warn" : "ok"}>{status.pausedUntil[acct] ? `Paused until ${when(status.pausedUntil[acct]!)}` : "Running"}</StatusPill>
                </li>
              ))}
              <li className="flex items-center gap-3 px-5 py-4">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-sand text-ink-soft">
                  <Monitor size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">PC bridge</p>
                  <p className="text-[12px] text-ink-soft">Coding and local folders on your Windows PC</p>
                </div>
                <StatusPill tone={status.bridgeOnline ? "ok" : "warn"}>{status.bridgeOnline ? "Online" : "Offline"}</StatusPill>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
