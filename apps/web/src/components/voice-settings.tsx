"use client";
import { useEffect, useState } from "react";
import { Check, KeyRound, LoaderCircle, Play, Square } from "lucide-react";
import { TEAM, type AgentId } from "@nexi/shared";
import { AgentAvatar } from "./agent-avatar";
import { SectionTitle } from "./brand";
import { Select } from "./select";

type Voice = { id: string; name: string; accent: string | null; previewUrl: string | null };
type Status = {
  hasKey: boolean;
  used: number;
  cap: number;
  quality: "standard" | "premium";
  autoRead: boolean;
  voices: Voice[];
  voicesError: string | null;
};

const LIVE = TEAM.filter((a) => a.phase === 1);
const nf = new Intl.NumberFormat("en-US");

/** ElevenLabs sample clip for a voice (free: no characters are spent). */
function PreviewButton({ voice }: { voice?: Voice }) {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  if (!voice?.previewUrl) return <span className="w-9" />;
  const playing = audio !== null;
  return (
    <button
      type="button"
      aria-label={playing ? `Stop ${voice.name} sample` : `Play ${voice.name} sample`}
      onClick={() => {
        if (audio) {
          audio.pause();
          setAudio(null);
          return;
        }
        const a = new Audio(voice.previewUrl!);
        a.onended = () => setAudio(null);
        void a.play();
        setAudio(a);
      }}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${playing ? "border-rust bg-rust text-on-rust" : "border-line bg-paper text-ink-soft hover:text-ink"}`}
    >
      {playing ? <Square size={13} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
    </button>
  );
}

export function VoiceSettings({ initialVoices }: { initialVoices: Partial<Record<AgentId, string>> }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [agentVoices, setAgentVoices] = useState(initialVoices);
  const [quality, setQuality] = useState<"standard" | "premium">("standard");
  const [cap, setCap] = useState("50000");
  const [autoRead, setAutoRead] = useState(false);
  const [save, setSave] = useState<"idle" | "busy" | "saved" | "error">("idle");

  useEffect(() => {
    void fetch("/api/voice/status")
      .then((r) => r.json())
      .then((s: Status) => {
        setStatus(s);
        setQuality(s.quality);
        setCap(String(s.cap));
        setAutoRead(s.autoRead);
      });
  }, []);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSave("busy");
    const res = await fetch("/api/voice/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agentVoices, quality, cap: Number(cap), autoRead }),
    });
    setSave(res.ok ? "saved" : "error");
  }

  const voices = status?.voices ?? [];
  const options = voices.map((v) => ({ value: v.id, label: v.name, hint: v.accent ?? undefined }));
  const pct = status ? Math.min(100, Math.round((status.used / Math.max(1, status.cap)) * 100)) : 0;

  return (
    <section aria-labelledby="voices-heading">
      <SectionTitle id="voices-heading" hint="Who sounds like whom when Nexi and the team speak.">Voices</SectionTitle>
      <div className="rounded-lg border border-line bg-paper p-4 sm:p-6">
        {!status ? (
          <p className="flex items-center gap-2 text-[14px] text-ink-soft">
            <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> Checking your ElevenLabs connection
          </p>
        ) : !status.hasKey ? (
          <div className="flex gap-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-blush text-rust-text">
              <KeyRound size={18} aria-hidden="true" />
            </span>
            <div className="space-y-2 text-[14px]">
              <p className="font-semibold">Add your ElevenLabs key to give the team their voices.</p>
              <p className="text-ink-soft">
                Open <code className="rounded bg-sand px-1">apps/web/.env.local</code> and add one line:{" "}
                <code className="rounded bg-sand px-1">ELEVENLABS_API_KEY=your-key</code>, then restart Nexi. The key stays on the
                server and is never shown in the browser.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={onSave} className="space-y-6">
            {status.voicesError && <p className="rounded-md bg-blush px-3 py-2 text-[13px] text-rust-deep">{status.voicesError}</p>}
            <ul className="space-y-4">
              {LIVE.map((a, i) => {
                const chosen = agentVoices[a.id] ?? voices[i % Math.max(1, voices.length)]?.id ?? "";
                return (
                  <li key={a.id} className="flex items-end gap-3">
                    <AgentAvatar id={a.id} size={40} />
                    <div className="min-w-0 flex-1">
                      <Select
                        label={`${a.name}'s voice`}
                        value={chosen}
                        options={options}
                        onChange={(v) => setAgentVoices((prev) => ({ ...prev, [a.id]: v }))}
                        placeholder="No voices on your account"
                        searchPlaceholder="Search voices"
                      />
                    </div>
                    <PreviewButton voice={voices.find((v) => v.id === chosen)} />
                  </li>
                );
              })}
            </ul>

            <fieldset className="space-y-2 text-[14px]">
              <legend className="font-semibold">Quality</legend>
              <div className="grid grid-cols-2 gap-2 pt-2">
                {(
                  [
                    ["standard", "Standard", "Fast, $0.04 per 1,000 characters"],
                    ["premium", "Premium", "Most natural, $0.08 per 1,000"],
                  ] as const
                ).map(([value, label, hint]) => (
                  <label key={value} className={`rounded-md border px-3 py-3 ${quality === value ? "border-rust bg-blush" : "border-line bg-paper"}`}>
                    <input type="radio" name="voiceQuality" value={value} checked={quality === value} onChange={() => setQuality(value)} className="sr-only" />
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-[12px] text-ink-soft">{hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="space-y-2 text-[14px]">
              <label className="block space-y-2">
                <span className="block font-semibold">Monthly limit (characters)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={5000}
                  value={cap}
                  onChange={(e) => setCap(e.target.value)}
                  className="block w-40 rounded-md border border-line bg-paper px-[14px] py-[10px] text-[14px]"
                />
              </label>
              <div className="h-2 overflow-hidden rounded-full bg-sand" aria-hidden="true">
                <div className={`h-full rounded-full ${pct >= 90 ? "bg-rust" : "bg-ok"}`} style={{ width: `${pct}%` }} />
              </div>
              <p className="text-[12px] text-ink-soft">
                {nf.format(status.used)} of {nf.format(status.cap)} used this month. Nexi never goes past this limit; replays are free.
              </p>
            </div>

            <label className="flex items-center gap-3 text-[14px]">
              <input type="checkbox" checked={autoRead} onChange={(e) => setAutoRead(e.target.checked)} className="h-4 w-4 accent-[var(--rust)]" />
              <span className="font-semibold">Read Nexi&apos;s new replies aloud</span>
            </label>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={save === "busy"}
                className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-3 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
              >
                {save === "busy" && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
                Save voices
              </button>
              {save === "saved" && (
                <span className="nexi-pop inline-flex items-center gap-1 text-[13px] font-semibold text-ok">
                  <Check size={15} aria-hidden="true" /> Saved
                </span>
              )}
              {save === "error" && <span className="text-[13px] text-rust-deep">Could not save. Check the limit is a whole number.</span>}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
