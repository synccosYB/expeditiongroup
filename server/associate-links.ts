import { eq, or, inArray } from "drizzle-orm";
import { associates, projects, projectAssociates, tasks, notes, folders, documents, checklistTemplates } from "@shared/schema";
import type { db } from "./db";

export async function associateLinks(tx: Pick<typeof db, "select">, id: number) {
  const links = await tx.select({ id: projectAssociates.projectId }).from(projectAssociates)
    .where(eq(projectAssociates.associateId, id));
  const jobs = await tx.select({ id: projects.id, name: projects.name }).from(projects)
    .where(or(eq(projects.municipalityId, id), inArray(projects.id, links.map(l => l.id))));
  const work = await tx.select({ id: tasks.id, name: tasks.title, project: tasks.projectId }).from(tasks)
    .where(or(eq(tasks.relatedAssociateId, id), eq(tasks.associateId, id)));
  const children = await tx.select({ id: associates.id, name: associates.name }).from(associates).where(eq(associates.parentAssociateId, id));
  const defaults = await tx.select({ name: checklistTemplates.name }).from(checklistTemplates).where(eq(checklistTemplates.municipalityId, id));
  const files = await tx.select({ name: documents.fileName }).from(documents).where(eq(documents.associateId, id));
  const directories = await tx.select({ name: folders.name }).from(folders).where(eq(folders.associateId, id));
  const comments = await tx.select({ id: notes.id, project: notes.projectId }).from(notes).where(eq(notes.associateId, id));
  const detail = `/associates/${id}`;
  return [
    ...jobs.map(j => ({ label: 'Project · '+j.name, href: '/projects/'+j.id })),
    ...work.map(t => ({ label: 'Task · '+t.name, href: t.project ? '/projects/'+t.project : '/tasks' })),
    ...children.map(c => ({ label: 'Department · '+c.name, href: '/associates/'+c.id })),
    ...defaults.map(d => ({ label: 'Default checklist · '+d.name, href: detail })),
    ...files.map(f => ({ label: 'Document · '+f.name, href: detail+'?tab=folders' })),
    ...directories.map(f => ({ label: 'Folder · '+f.name, href: detail+'?tab=folders' })),
    ...comments.map(n => ({ label: 'Note #'+n.id, href: n.project ? '/projects/'+n.project : detail })),
  ];
}
