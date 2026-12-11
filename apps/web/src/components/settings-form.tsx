"use client";
import { useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { Select, type SelectOption } from "./select";

const HOURS: SelectOption[] = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00` }));
const input = "block w-full rounded-md border border-line bg-paper px-[14px] py-[10px] text-[14px]";

export function SettingsForm({
  initial,
  timezones,
}: {
  initial: {
    timezone: string;
    ownerWhatsappChatId: string;
    nexiTone: "playful" | "professional";
    autoReplies: boolean;
    quietHours: { on: boolean; from: number; to: number };
  };
  timezones: SelectOption[];
}) {
  const [timezone, setTimezone] = useState(initial.timezone);
  const [chatId, setChatId] = useState(initial.ownerWhatsappChatId);
  const [tone, setTone] = useState(initial.nexiTone);
  const [autoReplies, setAutoReplies] = useState(initial.autoReplies);
  const [quiet, setQuiet] = useState(initial.quietHours);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "error">("idle");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ timezone, ownerWhatsappChatId: chatId, nexiTone: tone, autoReplies, quietHours: quiet }),
    });
    setState(res.ok ? "saved" : "error");
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <fieldset className="space-y-2 text-[14px]">
        <legend className="font-semibold">Nexi&apos;s tone</legend>
        <div className="grid grid-cols-2 gap-2 pt-2">
          {(
            [
              ["playful", "Playful", "Warm, a little flirty"],
              ["professional", "Professional", "Warm, no flirting"],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={value}
              className={`cursor-pointer rounded-md border px-3 py-3 ${tone === value ? "border-rust bg-blush" : "border-line bg-paper"}`}
            >
              <input type="radio" name="nexiTone" value={value} checked={tone === value} onChange={() => setTone(value)} className="sr-only" />
              <span className="block font-semibold">{label}</span>
              <span className="block text-[12px] text-ink-soft">{hint}</span>
            </label>
          ))}
        </div>
        <span className="block text-[12px] text-ink-soft">Switch to Professional when someone else can see your screen. Client messages are never affected.</span>
      </fieldset>
      <fieldset className="space-y-2 text-[14px]">
        <legend className="font-semibold">Client replies</legend>
        <div className="grid grid-cols-2 gap-2 pt-2">
          {(
            [
              [false, "Ask me first", "Every reply waits for your approval"],
              [true, "Send simple ones", "Greetings and thanks go out by themselves"],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={String(value)}
              className={`cursor-pointer rounded-md border px-3 py-3 ${autoReplies === value ? "border-rust bg-blush" : "border-line bg-paper"}`}
            >
              <input
                type="radio"
                name="autoReplies"
                value={String(value)}
                checked={autoReplies === value}
                onChange={() => setAutoReplies(value)}
                className="sr-only"
              />
              <span className="block font-semibold">{label}</span>
              <span className="block text-[12px] text-ink-soft">{hint}</span>
            </label>
          ))}
        </div>
        <span className="block text-[12px] text-ink-soft">Replies about money, numbers, dates or links always wait for you.</span>
      </fieldset>
      <fieldset className="space-y-2 text-[14px]">
        <legend className="font-semibold">Quiet hours</legend>
        <div className="grid grid-cols-2 gap-2 pt-2">
          {(
            [
              [false, "Off", "Alerts any time"],
              [true, "On", "No WhatsApp or ordinary alerts at night"],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={String(value)}
              className={`cursor-pointer rounded-md border px-3 py-3 ${quiet.on === value ? "border-rust bg-blush" : "border-line bg-paper"}`}
            >
              <input type="radio" name="quietHours" value={String(value)} checked={quiet.on === value} onChange={() => setQuiet((q) => ({ ...q, on: value }))} className="sr-only" />
              <span className="block font-semibold">{label}</span>
              <span className="block text-[12px] text-ink-soft">{hint}</span>
            </label>
          ))}
        </div>
        {quiet.on && (
          <div className="grid grid-cols-2 gap-2">
            <Select label="Quiet from" value={String(quiet.from)} options={HOURS} onChange={(v) => setQuiet((q) => ({ ...q, from: Number(v) }))} />
            <Select label="Until" value={String(quiet.to)} options={HOURS} onChange={(v) => setQuiet((q) => ({ ...q, to: Number(v) }))} />
          </div>
        )}
        <span className="block text-[12px] text-ink-soft">Urgent alerts still reach your phone. Everything waits on Home for the morning.</span>
      </fieldset>
      <div className="space-y-2">
        <Select label="Timezone" value={timezone} options={timezones} onChange={setTimezone} searchPlaceholder="Search city or region" />
        <span className="block text-[12px] text-ink-soft">Nexi sends your daily brief at 08:00 in this timezone.</span>
      </div>
      <label className="block space-y-2 text-[14px]">
        <span className="font-semibold">Your own WhatsApp chat id</span>
        <input value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder="923001234567 or a wa.me link" className={input} />
        <span className="block text-[12px] text-ink-soft">Urgent alerts go here. Your number must be in the WhatsApp connector&apos;s allowlist.</span>
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={state === "busy"}
          className="rounded-md bg-rust px-4 py-3 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-2">
            {state === "busy" && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
            Save settings
          </span>
        </button>
        {state === "saved" && (
          <span className="nexi-pop inline-flex items-center gap-1 text-[13px] font-semibold text-ok">
            <Check size={15} aria-hidden="true" /> Saved
          </span>
        )}
        {state === "error" && <span className="text-[13px] text-rust-deep">Could not save. Check the values and try again.</span>}
      </div>
    </form>
  );
}
