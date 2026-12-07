"use client";
import { useState } from "react";
import { KeyRound, LoaderCircle } from "lucide-react";
import { SectionTitle } from "./brand";
import { Select } from "./select";

type Kind = "github" | "vercel" | "netlify";
export type IntegrationItem = { id: number; kind: Kind; label: string; login: string | null; last4: string };

const KIND_LABEL: Record<Kind, string> = { github: "GitHub", vercel: "Vercel", netlify: "Netlify" };
const ERRORS: Record<string, string> = {
  token_rejected: "The provider did not accept this token. Check it and try again.",
  provider_unreachable: "Could not reach the provider. Try again in a minute.",
  encryption_key_missing: "The server has no encryption key yet (NEXI_ENCRYPTION_KEY), so tokens cannot be saved.",
  in_use: "A project uses this account. Change the project first.",
};

const input = "w-full rounded-md border border-line bg-paper px-3 py-3 text-[15px] outline-none focus:border-rust";
const smallButton = "rounded-md border border-line px-3 py-2 text-[12px] font-semibold hover:border-line-strong";

/** GitHub, Vercel and Netlify accounts Alice works with. Tokens go in once and never come back to the browser. */
export function IntegrationsSettings({ initial }: { initial: IntegrationItem[] }) {
  const [items, setItems] = useState(initial);
  const [kind, setKind] = useState<Kind>("github");
  const [label, setLabel] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);

  async function reload() {
    const res = await fetch("/api/integrations", { cache: "no-store" });
    if (res.ok) setItems((await res.json()).accounts);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, label, token }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(ERRORS[j.error] ?? "Could not add this account.");
        return;
      }
      setLabel("");
      setToken("");
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    setError(null);
    const res = await fetch(`/api/integrations/${id}`, { method: "DELETE" });
    setConfirming(null);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(ERRORS[j.error] ?? "Could not remove this account.");
      return;
    }
    await reload();
  }

  return (
    <section aria-labelledby="integrations-heading">
      <SectionTitle id="integrations-heading" hint="Tokens Alice uses to push code and deploy.">Connected accounts</SectionTitle>
      <div className="space-y-4 rounded-lg border border-line bg-paper p-4 text-[14px] sm:p-6">
        <p className="text-ink-soft">
          GitHub, Vercel and Netlify accounts Alice may use. Make a token on the provider&apos;s site and paste it here. Nexi keeps it encrypted and never shows it again.
        </p>
        {items.length > 0 && (
          <ul className="divide-y divide-line">
            {items.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-sand text-ink-soft">
                  <KeyRound size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.label}</p>
                  <p className="text-[12px] text-ink-soft">
                    {KIND_LABEL[a.kind]}
                    {a.login ? ` · ${a.login}` : ""} · …{a.last4}
                  </p>
                </div>
                {confirming === a.id ? (
                  <span className="flex gap-2">
                    <button type="button" onClick={() => remove(a.id)} className="rounded-md bg-rust px-3 py-2 text-[12px] font-semibold text-on-rust hover:bg-rust-hover">
                      Yes, remove
                    </button>
                    <button type="button" onClick={() => setConfirming(null)} className={smallButton}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button type="button" aria-label={`Remove ${a.label}`} onClick={() => setConfirming(a.id)} className={smallButton}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="space-y-3 border-t border-line pt-4">
          <Select
            label="Provider"
            value={kind}
            onChange={(v) => setKind(v as Kind)}
            options={(Object.keys(KIND_LABEL) as Kind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          />
          <label className="block space-y-2">
            <span className="font-semibold">Label</span>
            <input value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={60} placeholder="e.g. Growth Nexus GitHub" className={input} />
          </label>
          <label className="block space-y-2">
            <span className="font-semibold">Token</span>
            <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required minLength={10} className={input} />
          </label>
          {error && (
            <p role="alert" className="rounded-md bg-blush px-3 py-2 text-[13px] font-semibold text-rust-deep">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-3 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
          >
            {busy && <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />}
            Add account
          </button>
        </form>
      </div>
    </section>
  );
}
