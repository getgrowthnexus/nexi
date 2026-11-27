"use client";
import { useState } from "react";
import { Check } from "lucide-react";

const TIMEZONES = ["Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Europe/London", "America/New_York", "UTC"];
const input = "block w-full rounded-md border border-line bg-cream px-3 py-2.5 text-[14px]";

export function SettingsForm({ initial }: { initial: { timezone: string; ownerWhatsappChatId: string; nexiTone: "playful" | "professional" } }) {
  const [timezone, setTimezone] = useState(initial.timezone);
  const [chatId, setChatId] = useState(initial.ownerWhatsappChatId);
  const [tone, setTone] = useState(initial.nexiTone);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "error">("idle");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ timezone, ownerWhatsappChatId: chatId, nexiTone: tone }),
    });
    setState(res.ok ? "saved" : "error");
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <fieldset className="space-y-1.5 text-[14px]">
        <legend className="font-semibold">Nexi's tone</legend>
        <div className="grid grid-cols-2 gap-2 pt-1.5">
          {(
            [
              ["playful", "Playful", "Warm, a little flirty"],
              ["professional", "Professional", "Warm, no flirting"],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={value}
              className={`cursor-pointer rounded-md border px-3 py-2.5 ${tone === value ? "border-rust bg-blush" : "border-line bg-cream"}`}
            >
              <input type="radio" name="nexiTone" value={value} checked={tone === value} onChange={() => setTone(value)} className="sr-only" />
              <span className="block font-semibold">{label}</span>
              <span className="block text-[12px] text-ink-soft">{hint}</span>
            </label>
          ))}
        </div>
        <span className="block text-[12px] text-ink-soft">Switch to Professional when someone else can see your screen. Client messages are never affected.</span>
      </fieldset>
      <label className="block space-y-1.5 text-[14px]">
        <span className="font-semibold">Timezone</span>
        <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={input}>
          {TIMEZONES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <span className="block text-[12px] text-ink-soft">Nexi sends your daily brief at 08:00 in this timezone.</span>
      </label>
      <label className="block space-y-1.5 text-[14px]">
        <span className="font-semibold">Your own WhatsApp chat id</span>
        <input value={chatId} onChange={(e) => setChatId(e.target.value)} placeholder="923001234567@s.whatsapp.net" className={input} />
        <span className="block text-[12px] text-ink-soft">Urgent alerts go here. It must be a chat allowed in your WhatsApp connector.</span>
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={state === "busy"}
          className="rounded-md bg-rust px-4 py-2.5 text-[13px] font-bold text-on-rust hover:bg-rust-deep disabled:opacity-50"
        >
          Save settings
        </button>
        {state === "saved" && (
          <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-ok">
            <Check size={15} aria-hidden="true" /> Saved
          </span>
        )}
        {state === "error" && <span className="text-[13px] text-rust-deep">Could not save. Check the values and try again.</span>}
      </div>
    </form>
  );
}
