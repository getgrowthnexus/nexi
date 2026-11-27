"use client";
import { useState } from "react";

const TIMEZONES = ["Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Europe/London", "America/New_York", "UTC"];

export function SettingsForm({ initial }: { initial: { timezone: string; ownerWhatsappChatId: string } }) {
  const [timezone, setTimezone] = useState(initial.timezone);
  const [chatId, setChatId] = useState(initial.ownerWhatsappChatId);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "error">("idle");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ timezone, ownerWhatsappChatId: chatId }),
    });
    setState(res.ok ? "saved" : "error");
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Timezone</span>
        <select
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className="block w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700"
        >
          {TIMEZONES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Your own WhatsApp chat id</span>
        <input
          value={chatId}
          onChange={(e) => setChatId(e.target.value)}
          placeholder="923001234567@s.whatsapp.net"
          className="block w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 dark:border-neutral-700"
        />
        <span className="block text-xs opacity-60">Urgent alerts are sent here. It must be a chat allowed in your WhatsApp connector.</span>
      </label>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={state === "busy"}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
        >
          Save settings
        </button>
        {state === "saved" && <span className="text-sm opacity-70">Saved</span>}
        {state === "error" && <span className="text-sm text-red-600">Could not save</span>}
      </div>
    </form>
  );
}
