import { connection } from "next/server";
import { requireOwner } from "@/lib/session";
import { PageFrame } from "@/components/page-header";
import { CodeLive } from "@/components/code-live";
import { ProjectsList } from "@/components/projects-list";
import { codeProjectsView, codingOverview } from "@/lib/coding-data";
import { AgentAvatar } from "@/components/agent-avatar";

/** Code: a board of Alice's work (Queue, Working now, Needs you, Done) and the projects she knows. */
export default async function CodePage({ searchParams }: PageProps<"/code">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection(); // live data
  const tab = (await searchParams).tab === "projects" ? "projects" : "board";
  const [overview, projects] = await Promise.all([codingOverview(), codeProjectsView()]);
  const open = overview.queue.length + (overview.running ? 1 : 0);
  return (
    <PageFrame
      title="Code"
      tabs={[
        { href: "/code", label: "Board", active: tab === "board", count: open },
        { href: "/code?tab=projects", label: "Projects", active: tab === "projects", count: projects.length },
      ]}
      actions={
        <p className="hidden items-center gap-2 text-[12px] text-ink-soft lg:flex">
          <span className="flex -space-x-1">
            <AgentAvatar id="coding" size={20} />
            <AgentAvatar id="tester" size={20} />
          </span>
          Alice writes, Iqra checks, then it is merged.
        </p>
      }
    >
      {tab === "board" ? (
        <CodeLive running={overview.running} steps={overview.steps} queue={overview.queue} recent={overview.recent} />
      ) : (
        <div className="nexi-noscroll min-h-0 flex-1 md:overflow-y-auto">
          <ProjectsList projects={projects} />
        </div>
      )}
    </PageFrame>
  );
}
