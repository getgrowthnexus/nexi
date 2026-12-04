"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FolderGit2, LoaderCircle } from "lucide-react";
import { SectionTitle } from "./brand";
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
const input = "w-full rounded-md border border-line bg-paper px-3 py-3 text-[15px] outline-none focus:border-rust";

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
        <span className="font-semibold">Live URL</span>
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
        <button type="button" onClick={onDone} className="rounded-md border border-line px-3 py-2 text-[13px] font-semibold hover:border-ink-soft">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Projects Nexi learned from chat. The owner can fix the live URL and where it deploys. */
export function ProjectsList({ projects }: { projects: ProjectItem[] }) {
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <section aria-labelledby="projects-heading">
      <SectionTitle id="projects-heading">Projects</SectionTitle>
      {projects.length === 0 ? (
        <p className="text-[14px] text-ink-soft">No projects yet. Nexi asks about a project the first time you name it, then remembers it.</p>
      ) : (
        <ul className="space-y-4">
          {projects.map((p) => (
            <li key={p.id} className="rounded-band border border-line bg-paper p-4 text-[14px] shadow-soft">
              <div className="flex flex-wrap items-start gap-3">
                <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-sand text-ink-soft">
                  <FolderGit2 size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.name}</p>
                  <p className="break-all text-[12px] text-ink-soft">
                    {p.kind === "repo" ? p.repo : p.pcPath}
                    {p.aliases.length ? ` · also: ${p.aliases.join(", ")}` : ""}
                  </p>
                  <p className="text-[12px] text-ink-soft">
                    Deploys: {TARGETS.find((t) => t.value === p.deployTarget)?.label ?? p.deployTarget}
                    {p.liveUrl ? ` · ${p.liveUrl}` : ""}
                  </p>
                </div>
                {editing !== p.id && (
                  <button
                    type="button"
                    aria-label={`Edit ${p.name}`}
                    onClick={() => setEditing(p.id)}
                    className="rounded-md border border-line px-3 py-2 text-[12px] font-semibold hover:border-ink-soft"
                  >
                    Edit
                  </button>
                )}
              </div>
              {editing === p.id && <EditForm p={p} onDone={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
