"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FolderGit2, LoaderCircle } from "lucide-react";
import { Select } from "./select";

export type ProjectItem = {
  id: number;
  name: string;
  aliases: string[];
  kind: string;
  repo: string | null;
  pcPath: string | null;
  liveUrl: string | null;
  deployTarget: string;
  deployProjectId: string | null;
};

const TARGETS = [
  { value: "none", label: "Nowhere" },
  { value: "vps", label: "VPS (you deploy)" },
  { value: "vercel", label: "Vercel" },
  { value: "netlify", label: "Netlify" },
];
const input = "w-full rounded-md border border-line bg-paper px-[14px] py-[10px] text-[14px] outline-none focus:border-rust";

function EditForm({ p, onDone }: { p: ProjectItem; onDone: () => void }) {
  const router = useRouter();
  const [liveUrl, setLiveUrl] = useState(p.liveUrl ?? "");
  const [deployTarget, setDeployTarget] = useState(p.deployTarget);
  const [deployProjectId, setDeployProjectId] = useState(p.deployProjectId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-4 space-y-3 border-t border-line pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const res = await fetch(`/api/projects/${p.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ liveUrl, deployTarget, deployProjectId }),
        });
        setBusy(false);
        if (!res.ok) return setError("Could not save. Check the live URL (it must start with https://).");
        onDone();
        router.refresh();
      }}
    >
      <label className="block space-y-2">
        <span className="text-[12px] font-medium text-ink-soft">Live URL</span>
        <input value={liveUrl} onChange={(e) => setLiveUrl(e.target.value)} placeholder="https://" className={input} />
      </label>
      <Select label="Deploys to" value={deployTarget} onChange={setDeployTarget} options={TARGETS} />
      {(deployTarget === "vercel" || deployTarget === "netlify") && (
        <label className="block space-y-2">
          <span className="font-semibold">{deployTarget === "vercel" ? "Vercel project id" : "Netlify site id"}</span>
          <input value={deployProjectId} onChange={(e) => setDeployProjectId(e.target.value)} className={input} />
        </label>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-blush px-3 py-2 text-[13px] font-semibold text-rust-deep">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50">
          {busy && <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />}
          Save
        </button>
        <button type="button" onClick={onDone} className="rounded-md border border-line px-3 py-2 text-[13px] font-semibold hover:border-line-strong">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Projects Nexi learned from chat, as a table. The owner can fix the live URL and where it deploys. */
export function ProjectsList({ projects }: { projects: ProjectItem[] }) {
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <section aria-labelledby="projects-heading" className="mx-auto w-full max-w-5xl p-4 sm:p-6">
      <h2 id="projects-heading" className="sr-only">
        Projects
      </h2>
      {projects.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong px-6 py-10 text-center text-[14px] text-ink-soft">
          No projects yet. Nexi asks about a project the first time you name it, then remembers it.
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg bg-paper shadow-[0_0_0_1px_var(--line)]">
          <div className="hidden grid-cols-[1.4fr_1.4fr_1fr_1.2fr_72px] gap-4 border-b border-line px-4 py-3 text-[12px] font-medium text-ink-soft md:grid">
            <span>Project</span>
            <span>Source</span>
            <span>Deploys to</span>
            <span>Live site</span>
            <span />
          </div>
          <ul className="divide-y divide-line">
            {projects.map((p) => (
              <li key={p.id} className="px-4 py-3 text-[13px]">
                <div className="grid items-center gap-x-4 gap-y-1 md:grid-cols-[1.4fr_1.4fr_1fr_1.2fr_72px]">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-sand text-ink-soft">
                      <FolderGit2 size={15} aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{p.name}</span>
                      {p.aliases.length > 0 && <span className="block truncate text-[12px] text-ink-soft">also {p.aliases.join(", ")}</span>}
                    </span>
                  </div>
                  <code className="truncate text-[12px] text-ink-soft">{p.kind === "repo" ? p.repo : p.pcPath}</code>
                  <span className="text-ink-soft">{TARGETS.find((t) => t.value === p.deployTarget)?.label ?? p.deployTarget}</span>
                  <span className="truncate">
                    {p.liveUrl ? (
                      <a href={p.liveUrl} target="_blank" rel="noreferrer" className="hover:underline">
                        {p.liveUrl}
                      </a>
                    ) : (
                      <span className="text-ink-soft">None</span>
                    )}
                  </span>
                  <span className="md:text-right">
                    {editing !== p.id && (
                      <button
                        type="button"
                        aria-label={`Edit ${p.name}`}
                        onClick={() => setEditing(p.id)}
                        className="h-8 rounded-md border border-line px-3 text-[12px] font-medium hover:border-line-strong hover:bg-sand"
                      >
                        Edit
                      </button>
                    )}
                  </span>
                </div>
                {editing === p.id && (
                  <div className="max-w-lg">
                    <EditForm p={p} onDone={() => setEditing(null)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
