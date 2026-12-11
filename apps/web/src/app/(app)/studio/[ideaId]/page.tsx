import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft, FileText, Image as ImageIcon, Type } from "lucide-react";
import { CANVAS, Panel } from "@/components/page-header";
import { CopyButton, Rewrite } from "@/components/studio";
import { studioIdea } from "@/lib/studio-data";
import { requireOwner } from "@/lib/session";

export default async function ScriptPage({ params }: PageProps<"/studio/[ideaId]">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const id = Number((await params).ideaId);
  const idea = Number.isInteger(id) && id > 0 ? await studioIdea(id) : null;
  if (!idea || idea.status === "dropped") notFound();
  const words = idea.script ? idea.script.split(/\s+/).filter((w) => !/^VISUAL:|^\[/.test(w)).length : 0;
  const minutes = Math.max(1, Math.round(words / 150)); // about 150 spoken words a minute

  return (
    <main className={CANVAS}>
     <div className="mx-auto w-full max-w-4xl">
      <Link href={`/studio?channel=${idea.channelId}`} className="mb-[6px] inline-flex items-center gap-2 text-[12px] font-medium text-ink-soft hover:text-ink">
        <ArrowLeft size={14} aria-hidden="true" />
        {idea.channel.name}
      </Link>
      <h2 className="text-[24px] font-bold leading-[1.2] tracking-[-0.02em] text-ink">{idea.title}</h2>
      <p className="mt-[6px] max-w-[600px] text-[14px] leading-[1.6] text-ink-soft">“{idea.hook}”</p>
      {idea.script && <p className="mt-2 text-[12px] text-ink-soft">{`About ${words.toLocaleString("en")} spoken words, ~${minutes} min of narration`}</p>}

      <div className="mt-8">
        <Rewrite ideaId={idea.id} writing={idea.status === "scripting"} />
      </div>

      {idea.script && (
        <div className="mt-8 space-y-6">
          <Panel>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 className="flex items-center gap-2 text-[15px] font-bold tracking-[-0.01em] text-ink">
                <FileText size={15} aria-hidden="true" />
                Script
              </h2>
              <CopyButton text={idea.script} label="Copy script" />
            </div>
            <div data-testid="script" className="space-y-3 text-[14px] leading-[1.7]">
              {idea.script.split("\n").map((line, i) =>
                /^\[.*\]/.test(line.trim()) ? (
                  <h3 key={i} className="pt-4 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">
                    {line.trim()}
                  </h3>
                ) : /^VISUAL:/i.test(line.trim()) ? (
                  <p key={i} className="rounded-md bg-sand px-4 py-2 text-[13px] text-ink-soft">
                    {line.trim()}
                  </p>
                ) : line.trim() ? (
                  <p key={i}>{line}</p>
                ) : null,
              )}
            </div>
          </Panel>

          {idea.extras && (
            <div className="grid gap-8 md:grid-cols-2">
              <Panel>
                <h2 className="mb-4 flex items-center gap-2 text-[13px] font-semibold text-ink-soft">
                  <Type size={15} aria-hidden="true" />
                  Title options
                </h2>
                <ul className="space-y-2">
                  {idea.extras.titleOptions.map((t) => (
                    <li key={t} className="rounded-2xl bg-sand px-4 py-3 text-[14px] font-medium">
                      {t}
                    </li>
                  ))}
                </ul>
                <h2 className="mb-4 mt-8 flex items-center gap-2 text-[13px] font-semibold text-ink-soft">
                  <ImageIcon size={15} aria-hidden="true" />
                  Thumbnail ideas
                </h2>
                <ul className="space-y-2">
                  {idea.extras.thumbnailIdeas.map((t) => (
                    <li key={t} className="text-[13px] leading-6">
                      {t}
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel>
                <div className="mb-4 flex items-center justify-between gap-4">
                  <h2 className="text-[13px] font-semibold text-ink-soft">Description</h2>
                  <CopyButton text={idea.extras.description} />
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-6">{idea.extras.description}</p>
              </Panel>
            </div>
          )}
        </div>
      )}
     </div>
    </main>
  );
}
