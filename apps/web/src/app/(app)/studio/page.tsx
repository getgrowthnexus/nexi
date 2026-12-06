import Link from "next/link";
import { connection } from "next/server";
import { Clapperboard } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { AddChannel, StudioBoard } from "@/components/studio";
import { studioView } from "@/lib/studio-data";
import { ChannelNumbers, YouTubeConnect, YouTubeSetup } from "@/components/youtube-panel";
import { youtubeRedirectUri } from "@/lib/youtube-link";
import { requireOwner } from "@/lib/session";

export default async function StudioPage({ searchParams }: PageProps<"/studio">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const sp = await searchParams;
  const raw = Number(sp.channel);
  const result = typeof sp.yt === "string" ? sp.yt : null;
  const v = await studioView(Number.isInteger(raw) && raw > 0 ? raw : null);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <PageHeader icon={Clapperboard} title="Studio" subtitle="Mahi finds video ideas, writes full scripts and answers comments.">
        {v.youtube.ready && <YouTubeConnect yt={v.youtube} result={result} />}
      </PageHeader>
      {!v.youtube.ready && <YouTubeSetup redirectUri={youtubeRedirectUri()} />}
      {!v.channel ? (
        <AddChannel first />
      ) : (
        <>
          <nav aria-label="Channels" className="mb-8 flex flex-wrap items-center gap-2">
            {v.channels.map((c) => (
              <Link
                key={c.id}
                href={`/studio?channel=${c.id}`}
                aria-current={c.id === v.channel!.id ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors ${
                  c.id === v.channel!.id ? "bg-rust text-on-rust shadow-soft" : "border border-line text-ink-soft hover:border-ink-soft hover:text-ink"
                }`}
              >
                {c.name}
              </Link>
            ))}
            <AddChannel />
          </nav>
          <ChannelNumbers channel={v.channel} yt={v.youtube} />
          <StudioBoard channel={v.channel} ideas={v.ideas} ideasPending={v.ideasPending} lastError={v.lastError} />
        </>
      )}
    </main>
  );
}
