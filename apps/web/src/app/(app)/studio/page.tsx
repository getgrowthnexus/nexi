import Link from "next/link";
import { connection } from "next/server";
import { PageFrame, Pane, PaneLabel } from "@/components/page-header";
import { AddChannel, StudioBoard } from "@/components/studio";
import { studioView } from "@/lib/studio-data";
import { ChannelNumbers, YouTubeConnect, YouTubeSetup } from "@/components/youtube-panel";
import { youtubeRedirectUri } from "@/lib/youtube-link";
import { requireOwner } from "@/lib/session";
import { AgentAvatar } from "@/components/agent-avatar";

export default async function StudioPage({ searchParams }: PageProps<"/studio">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const sp = await searchParams;
  const raw = Number(sp.channel);
  const result = typeof sp.yt === "string" ? sp.yt : null;
  const v = await studioView(Number.isInteger(raw) && raw > 0 ? raw : null);
  const ch = v.channel;

  const counts = (id: number) => (ch && id === ch.id ? v.ideas.filter((i) => i.status === "scripted").length : null);

  return (
    <PageFrame
      title="Studio"
      actions={
        <>
          <span className="hidden items-center gap-2 text-[12px] text-ink-soft lg:flex">
            <AgentAvatar id="youtube" size={20} />
            Mahi finds ideas, writes scripts and drafts comment replies.
          </span>
          {v.youtube.ready && <YouTubeConnect yt={v.youtube} result={result} />}
        </>
      }
    >
      {!ch ? (
        <Pane>
          <AddChannel first />
          {!v.youtube.ready && (
            <div className="mx-auto max-w-2xl px-6 pb-6">
              <YouTubeSetup redirectUri={youtubeRedirectUri()} />
            </div>
          )}
        </Pane>
      ) : (
        <>
          <Pane side="left" label="Channels" className="p-4">
            <PaneLabel>Channels</PaneLabel>
            <nav aria-label="Channels" className="mb-4 space-y-1">
              {v.channels.map((c) => {
                const active = c.id === ch.id;
                const n = counts(c.id);
                return (
                  <Link
                    key={c.id}
                    href={`/studio?channel=${c.id}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-md px-2 py-2 ${active ? "bg-sand text-ink" : "text-ink-soft hover:bg-sand/60 hover:text-ink"}`}
                  >
                    <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-[color-mix(in_srgb,var(--agent-mahi)_18%,transparent)] text-[13px] font-semibold text-[var(--agent-mahi)]">
                      {c.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{c.name}</span>
                      <span className="block truncate text-[11px] text-ink-soft">{c.ytChannelId ? "Linked to YouTube" : c.language}</span>
                    </span>
                    {n ? <span className="rounded-sm bg-ok-tint px-1 text-[11px] tabular-nums text-ok">{n}</span> : null}
                  </Link>
                );
              })}
            </nav>
            <AddChannel />
          </Pane>

          <Pane label="Board">
            <StudioBoard channel={ch} ideas={v.ideas} ideasPending={v.ideasPending} lastError={v.lastError} />
          </Pane>

          <Pane side="right" label="Channel" className="space-y-6 p-4">
            <div>
              <PaneLabel>About this channel</PaneLabel>
              <h2 className="nexi-display px-1 text-[24px] leading-tight">{ch.name}</h2>
              <dl className="mt-3 space-y-2 px-1 text-[13px]">
                {(
                  [
                    ["About", ch.niche],
                    ["Watched by", ch.audience],
                    ["Style", ch.style],
                    ["Language", ch.language],
                  ] as const
                )
                  .filter(([, val]) => val)
                  .map(([k, val]) => (
                    <div key={k} className="grid grid-cols-[88px_1fr] gap-2">
                      <dt className="text-ink-soft">{k}</dt>
                      <dd className="min-w-0">{val}</dd>
                    </div>
                  ))}
              </dl>
            </div>
            {ch.ytChannelId && (
              <div>
                <PaneLabel>YouTube</PaneLabel>
                <ChannelNumbers channel={ch} yt={v.youtube} />
              </div>
            )}
            {!v.youtube.ready && <YouTubeSetup redirectUri={youtubeRedirectUri()} />}
          </Pane>
        </>
      )}
    </PageFrame>
  );
}
