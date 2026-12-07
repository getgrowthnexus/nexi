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

const input = "w-full rounded-md border border-line bg-cream px-3 py-2 text-[14px] outline-none focus:border-rust";

export function AddChannel({ first = false }: { first?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", niche: "", audience: "", style: "", language: "English" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 rounded-md border border-dashed border-line-strong px-3 py-2 text-[13px] font-medium text-ink-soft hover:bg-sand hover:text-ink">
        <Plus size={15} aria-hidden="true" />
        Add channel
      </button>
    );

  const form = (
    <form
      aria-label="New channel"
      className={`nexi-pop w-full space-y-4 rounded-lg bg-paper p-6 ${first ? "shadow-[0_0_0_1px_var(--line)]" : "shadow-pop"}`}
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
          <h2 className="text-[16px] font-semibold">{first ? "Tell Mahi about your first channel" : "New channel"}</h2>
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
      <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50">
        {busy ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <Check size={15} aria-hidden="true" />}
        Save channel
      </button>
    </form>
  );
  if (first) return <div className="mx-auto w-full max-w-2xl p-6">{form}</div>;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="w-full max-w-xl">{form}</div>
    </div>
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

  const ideasCol = ideas.filter((i) => i.status === "new" || i.status === "failed");
  const writingCol = ideas.filter((i) => i.status === "scripting");
  const scripted = ideas.filter((i) => i.status === "scripted");

  const ideaCard = (i: StudioIdea) => {
    const st = STATUS[i.status] ?? STATUS.new!;
    const writing = i.status === "scripting";
    return (
      <li key={i.id} data-testid="studio-idea" className="nexi-pop rounded-lg bg-paper p-4 shadow-[0_0_0_1px_var(--line)]" style={writing ? { boxShadow: "inset 3px 0 0 var(--agent-mahi), 0 0 0 1px var(--line)" } : undefined}>
        <span className={`inline-block rounded-sm px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
        <h3 className="mt-2 text-[14px] font-semibold leading-snug">{i.title}</h3>
        <p className="mt-2 text-[13px] leading-6">“{i.hook}”</p>
        <p className="mt-1 text-[12px] leading-5 text-ink-soft">{i.why}</p>
        {!writing && (
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => act(`s${i.id}`, "/api/studio/requests", { kind: "script", ideaId: i.id })}
              className="inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-md bg-rust px-3 text-[12px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
            >
              {busy === `s${i.id}` ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <Wand2 size={14} aria-hidden="true" />}
              {i.status === "failed" ? "Try again" : "Write script"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              aria-label={`Drop ${i.title}`}
              onClick={() => act(`d${i.id}`, `/api/studio/ideas/${i.id}`, { action: "drop" })}
              className="inline-flex h-8 items-center gap-2 rounded-md px-2 text-[12px] font-medium text-ink-soft hover:bg-sand hover:text-rust-deep"
            >
              <Trash2 size={14} aria-hidden="true" />
              Drop
            </button>
          </div>
        )}
        {writing && (
          <p className="mt-4 flex items-center gap-2 text-[12px] text-ink-soft">
            <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />
            Writing…
          </p>
        )}
      </li>
    );
  };

  const col = (id: string, title: string, count: number, children: React.ReactNode, empty: string) => (
    <section aria-labelledby={id} className="flex min-w-0 flex-col">
      <h2 id={id} className="flex h-10 items-center gap-2 px-1 text-[13px] font-semibold">
        {title}
        <span className="rounded-sm bg-sand px-2 text-[11px] text-ink-soft">{count}</span>
      </h2>
      {count === 0 && !(id === "ideas-heading" && ideasPending) ? <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-[12px] text-ink-soft">{empty}</p> : children}
    </section>
  );

  return (
    <div>
      <section aria-label="Ask Mahi" className="border-b border-line px-6 py-4">
        <div className="flex items-center gap-4">
          <AgentAvatar id="youtube" size={32} ring={ideasPending ? "online" : undefined} />
          <h2 className="shrink-0 text-[14px] font-semibold">{ideasPending ? "Mahi is finding ideas…" : "What should Mahi look for?"}</h2>
          <form
            className="flex min-w-0 flex-1 gap-2"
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
              className={`${input} min-w-0 flex-1`}
            />
            <button
              type="submit"
              disabled={ideasPending || busy !== null}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
            >
              {ideasPending || busy === "ideas" ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <Sparkles size={15} aria-hidden="true" />}
              Get 5 ideas
            </button>
          </form>
        </div>
        {(error || lastError) && (
          <p role="alert" className="mt-2 text-[13px] text-rust-deep">
            {error ?? `Last try failed: ${lastError}`}
          </p>
        )}
      </section>

      <div className="@container p-6"><div className="grid gap-6 @lg:grid-cols-2 @2xl:grid-cols-3">
        {col(
          "ideas-heading",
          "Ideas",
          ideasCol.length,
          <ul className="space-y-3">
            {ideasPending &&
              [0, 1].map((k) => (
                <li key={`sk${k}`} aria-hidden="true" className="space-y-3 rounded-lg bg-paper p-4 shadow-[0_0_0_1px_var(--line)]">
                  <div className="nexi-skeleton h-4 w-2/3" />
                  <div className="nexi-skeleton h-3 w-full" />
                  <div className="nexi-skeleton h-3 w-5/6" />
                </li>
              ))}
            {ideasCol.map(ideaCard)}
          </ul>,
          "No ideas yet. Ask Mahi above, with or without a direction.",
        )}
        {col("writing-heading", "Writing", writingCol.length, <ul className="space-y-3">{writingCol.map(ideaCard)}</ul>, "Pick an idea and press Write script.")}
        {col(
          "scripts-heading",
          "Scripts ready",
          scripted.length,
          <ul className="space-y-2">
            {scripted.map((i) => (
              <li key={i.id}>
                <Link href={`/studio/${i.id}`} className="flex items-center gap-3 rounded-lg bg-paper p-3 shadow-[0_0_0_1px_var(--line)] hover:bg-sand">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-ok-tint text-ok">
                    <FileText size={15} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold">{i.title}</span>
                    <span className="block truncate text-[12px] text-ink-soft">{i.hook}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>,
          "Finished scripts land here.",
        )}
      </div>
      </div>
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
      className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] font-medium hover:border-line-strong hover:bg-sand"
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
