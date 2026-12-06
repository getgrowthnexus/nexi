"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, FileText, LoaderCircle, Plus, Sparkles, Trash2, Wand2, X } from "lucide-react";
import type { StudioChannel, StudioIdea } from "@/lib/studio-data";
import { AgentAvatar } from "./agent-avatar";

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return { ok: true };
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: false, error: res.status === 400 ? "Please check the fields." : (j.error ?? "Could not save. Try again.") };
}

/** While Mahi is working, the page refreshes itself every few seconds. */
export function useRefreshWhile(active: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [active, router]);
}

const input = "w-full rounded-2xl border border-line bg-cream px-4 py-3 text-[14px] outline-none focus:border-ink-soft";

export function AddChannel({ first = false }: { first?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", niche: "", audience: "", style: "", language: "English" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-md bg-sand px-4 py-2 text-[13px] font-medium hover:bg-line">
        <Plus size={15} aria-hidden="true" />
        Add channel
      </button>
    );

  return (
    <form
      aria-label="New channel"
      className="nexi-raised nexi-pop w-full space-y-4 rounded-band p-8"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await post("/api/studio/channels", f);
        setBusy(false);
        if (!r.ok) return setError(r.error ?? null);
        setOpen(false);
        router.refresh();
      }}
    >
      <div className="flex items-center gap-3">
        <AgentAvatar id="youtube" size={36} />
        <div className="flex-1">
          <h2 className="text-[16px] font-bold">{first ? "Tell Mahi about your first channel" : "New channel"}</h2>
          <p className="text-[13px] text-ink-soft">The more she knows, the better the ideas.</p>
        </div>
        {!first && (
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-sand">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-2 text-[13px] font-medium">
          <span>Channel name</span>
          <input required value={f.name} onChange={set("name")} className={input} placeholder="Lost Empires" />
        </label>
        <label className="space-y-2 text-[13px] font-medium">
          <span>Language of the scripts</span>
          <input required value={f.language} onChange={set("language")} className={input} placeholder="English, Urdu, Hindi…" />
        </label>
        <label className="space-y-2 text-[13px] font-medium sm:col-span-2">
          <span>What the channel is about</span>
          <input required minLength={3} value={f.niche} onChange={set("niche")} className={input} placeholder="Documentaries about forgotten South Asian history" />
        </label>
        <label className="space-y-2 text-[13px] font-medium">
          <span>Who watches (optional)</span>
          <input value={f.audience} onChange={set("audience")} className={input} placeholder="18-35, curious, watches at night" />
        </label>
        <label className="space-y-2 text-[13px] font-medium">
          <span>Style and length (optional)</span>
          <input value={f.style} onChange={set("style")} className={input} placeholder="Calm narration, 12-15 minutes" />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-rust-deep">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-md bg-rust px-5 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50">
        {busy ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <Check size={15} aria-hidden="true" />}
        Save channel
      </button>
    </form>
  );
}

const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: "Idea", cls: "bg-sand text-ink-soft" },
  scripting: { label: "Mahi is writing", cls: "bg-warn-tint text-warn" },
  scripted: { label: "Script ready", cls: "bg-ok-tint text-ok" },
  failed: { label: "Failed", cls: "bg-rust-deep/10 text-rust-deep" },
};

export function StudioBoard({ channel, ideas, ideasPending, lastError }: { channel: StudioChannel; ideas: StudioIdea[]; ideasPending: boolean; lastError: string | null }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useRefreshWhile(ideasPending || ideas.some((i) => i.status === "scripting"));

  async function act(key: string, url: string, body: unknown) {
    setBusy(key);
    setError(null);
    const r = await post(url, body);
    setBusy(null);
    if (!r.ok) setError(r.error ?? null);
    router.refresh();
  }

  const scripted = ideas.filter((i) => i.status === "scripted");
  const open = ideas.filter((i) => i.status !== "scripted");

  return (
    <div className="space-y-10">
      <section aria-label="Ask Mahi" className="nexi-raised rounded-band p-8">
        <div className="flex items-start gap-4">
          <AgentAvatar id="youtube" size={44} ring={ideasPending ? "online" : undefined} />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-ink-soft">{[channel.niche, channel.audience, channel.style, channel.language].filter(Boolean).join(" · ")}</p>
            <h2 className="mt-1 text-[20px] font-bold tracking-[-0.03em]">{ideasPending ? "Mahi is finding ideas…" : "What should Mahi look for?"}</h2>
            <form
              className="mt-4 flex flex-col gap-3 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                void act("ideas", "/api/studio/requests", { kind: "ideas", channelId: channel.id, note: note.trim() || undefined }).then(() => setNote(""));
              }}
            >
              <input
                aria-label="Direction for Mahi"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={ideasPending}
                placeholder="Optional: “more on the Mughals”, “mysteries”, “shorts under 60s”…"
                className={`${input} flex-1`}
              />
              <button
                type="submit"
                disabled={ideasPending || busy !== null}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-rust px-5 py-3 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
              >
                {ideasPending || busy === "ideas" ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <Sparkles size={15} aria-hidden="true" />}
                Get 5 ideas
              </button>
            </form>
            {(error || lastError) && (
              <p role="alert" className="mt-3 text-[13px] text-rust-deep">
                {error ?? `Last try failed: ${lastError}`}
              </p>
            )}
          </div>
        </div>
      </section>

      {ideasPending && ideas.length === 0 && (
        <ul aria-hidden="true" className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <li key={i} className="nexi-raised space-y-3 rounded-[24px] p-6">
              <div className="nexi-skeleton h-5 w-2/3" />
              <div className="nexi-skeleton h-4 w-full" />
              <div className="nexi-skeleton h-4 w-5/6" />
            </li>
          ))}
        </ul>
      )}

      {scripted.length > 0 && (
        <section aria-labelledby="scripts-heading">
          <h2 id="scripts-heading" className="mb-4 px-1 text-[13px] font-semibold text-ink-soft">
            Scripts ({scripted.length})
          </h2>
          <ul className="nexi-raised divide-y divide-line rounded-band px-2">
            {scripted.map((i) => (
              <li key={i.id}>
                <Link href={`/studio/${i.id}`} className="flex items-center gap-4 rounded-2xl px-4 py-4 hover:bg-cream/60">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ok-tint text-ok">
                    <FileText size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{i.title}</span>
                    <span className="block truncate text-[12px] text-ink-soft">{i.hook}</span>
                  </span>
                  <span className="text-[12px] font-medium text-ink-soft">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {open.length > 0 && (
        <section aria-labelledby="ideas-heading">
          <h2 id="ideas-heading" className="mb-4 px-1 text-[13px] font-semibold text-ink-soft">
            Ideas ({open.length})
          </h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {open.map((i) => {
              const st = STATUS[i.status] ?? STATUS.new!;
              const writing = i.status === "scripting";
              return (
                <li key={i.id} data-testid="studio-idea" className="nexi-raised nexi-pop flex flex-col rounded-[24px] p-6">
                  <span className={`self-start rounded-full px-3 py-1 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
                  <h3 className="mt-3 text-[16px] font-bold leading-snug tracking-[-0.02em]">{i.title}</h3>
                  <p className="mt-2 text-[13px] leading-6">“{i.hook}”</p>
                  <p className="mt-2 flex-1 text-[12px] leading-5 text-ink-soft">{i.why}</p>
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={writing || busy !== null}
                      onClick={() => act(`s${i.id}`, "/api/studio/requests", { kind: "script", ideaId: i.id })}
                      className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
                    >
                      {writing || busy === `s${i.id}` ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <Wand2 size={15} aria-hidden="true" />}
                      {writing ? "Writing…" : i.status === "failed" ? "Try again" : "Write script"}
                    </button>
                    {!writing && (
                      <button
                        type="button"
                        disabled={busy !== null}
                        aria-label={`Drop ${i.title}`}
                        onClick={() => act(`d${i.id}`, `/api/studio/ideas/${i.id}`, { action: "drop" })}
                        className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-sand hover:text-rust-deep"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        Drop
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!ideasPending && ideas.length === 0 && <p className="px-1 text-[14px] text-ink-soft">No ideas yet. Ask Mahi above, with or without a direction.</p>}
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="inline-flex items-center gap-2 rounded-md bg-sand px-4 py-2 text-[13px] font-medium hover:bg-line"
    >
      {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {done ? "Copied" : label}
    </button>
  );
}

/** On the script page: rewrite with a direction ("shorter", "more drama"), or wait while Mahi writes. */
export function Rewrite({ ideaId, writing }: { ideaId: number; writing: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useRefreshWhile(writing);
  if (writing)
    return (
      <p role="status" className="flex items-center gap-2 text-[14px] text-ink-soft">
        <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />
        Mahi is writing. This page updates by itself.
      </p>
    );
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await post("/api/studio/requests", { kind: "script", ideaId, note: note.trim() || undefined });
        setBusy(false);
        if (!r.ok) return setError(r.error ?? null);
        setNote("");
        router.refresh();
      }}
    >
      <input aria-label="What to change" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Rewrite with a direction: “shorter”, “more suspense”…" className={`${input} flex-1`} />
      <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-md bg-sand px-5 py-3 text-[13px] font-semibold hover:bg-line disabled:opacity-50">
        {busy ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <Wand2 size={15} aria-hidden="true" />}
        Rewrite
      </button>
      {error && (
        <p role="alert" className="text-[13px] text-rust-deep">
          {error}
        </p>
      )}
    </form>
  );
}
