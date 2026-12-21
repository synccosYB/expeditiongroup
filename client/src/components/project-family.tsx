import { Link } from "wouter";
import type { Project, Task } from "@shared/schema";
import { formatAddress } from "@shared/format-address";
import { StatusBadge } from "@/components/status-badge";

export type RelatedProject = Pick<Project, "id" | "name" | "address" | "city" | "state" | "zip" | "status"> & {
  tasks: Pick<Task, "id" | "title" | "status" | "projectId">[];
};
type Family = { parentProjectId: number | null; family?: RelatedProject[] };
export function familyTasks(project: Family) {
  return project.family?.flatMap(row => row.tasks) ?? [];
}
export function AddressTasks({ project }: { project: Family }) {
  if (!familyTasks(project).length) return null;
  return <section className="mb-4 space-y-3" aria-label="Tasks by address">
    {project.family?.filter(row => row.tasks.length).map(row =>
      <div key={row.id} className="rounded-lg border bg-card">
        <h3 className="px-3 py-2 text-sm font-semibold break-words">{row.name} · {formatAddress(row)}</h3>
        {row.tasks.map(task =>
          <Link key={task.id} href={`/projects/${row.id}?tab=tasks`}
            className="flex items-center justify-between gap-2 border-t p-3 text-sm hover:bg-muted">
            <span className="min-w-0 break-words">{task.title}</span>
            <StatusBadge type="task" status={task.status} />
          </Link>)}
      </div>)}
  </section>;
}

export function ProjectHierarchy({ project }: { project: Family }) {
  const parentId = project.parentProjectId;
  const related = project.family;
  if (!related?.length) return null;
  return (
    <section aria-label="Project hierarchy" className="min-w-0 rounded-lg border bg-card">
      <h2 className="px-4 py-2 text-sm font-semibold">
        {parentId ? "Parent project" : "Sub-Projects"}{!parentId && related ? " (" + related.length + ")" : ""}
      </h2>

        <div className="max-h-64 overflow-y-auto">
          {related?.map(row => (
            <Link key={row.id} href={`/projects/${row.id}`}
              className="flex items-center justify-between gap-3 border-t px-4 py-2 text-sm hover:bg-muted focus-visible:bg-muted">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span className="block font-medium">{row.name}</span>
                <span className="block text-muted-foreground">
                  {formatAddress(row) || "No address recorded"}
                </span>
              </span>
              <span className="shrink-0"><StatusBadge status={row.status} type="project" /></span>
            </Link>
          ))}
        </div>
    </section>
  );
}

