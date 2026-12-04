import { Code2 } from "lucide-react";
import { connection } from "next/server";
import { requireOwner } from "@/lib/session";
import { PageHeader } from "@/components/page-header";
import { CodeLive } from "@/components/code-live";
import { ProjectsList } from "@/components/projects-list";
import { codeProjectsView, codingOverview } from "@/lib/coding-data";

export default async function CodePage() {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection(); // live data
  const [overview, projects] = await Promise.all([codingOverview(), codeProjectsView()]);
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <PageHeader icon={Code2} title="Code" subtitle="Alice writes the code, Iqra checks it, then it is merged." />
      <div className="space-y-12">
        <CodeLive running={overview.running} steps={overview.steps} queue={overview.queue} recent={overview.recent} />
        <ProjectsList projects={projects} />
      </div>
    </main>
  );
}
