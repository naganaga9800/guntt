import Dexie, { type Table } from 'dexie';
import type { Dependency, Project, ProjectSnapshot, Task } from '../domain/types';

class GunttDatabase extends Dexie {
  projects!: Table<Project, string>;
  tasks!: Table<Task, string>;
  dependencies!: Table<Dependency, string>;

  constructor() {
    super('GunttAppDB');
    this.version(1).stores({
      projects: 'id, updatedAt',
      tasks: 'id, projectId, parentId, order',
      dependencies: 'id, projectId, fromTaskId, toTaskId',
    });
  }
}

export const db = new GunttDatabase();

export async function listProjects(): Promise<Project[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray();
}

export async function loadProjectSnapshot(projectId: string): Promise<ProjectSnapshot | null> {
  const project = await db.projects.get(projectId);
  if (!project) return null;
  const [tasks, dependencies] = await Promise.all([
    db.tasks.where('projectId').equals(projectId).toArray(),
    db.dependencies.where('projectId').equals(projectId).toArray(),
  ]);
  return { project, tasks, dependencies };
}

export async function saveProjectSnapshot(snapshot: ProjectSnapshot): Promise<void> {
  const { project, tasks, dependencies } = snapshot;
  await db.transaction('rw', db.projects, db.tasks, db.dependencies, async () => {
    await db.projects.put(project);
    await db.tasks.where('projectId').equals(project.id).delete();
    if (tasks.length > 0) {
      await db.tasks.bulkPut(tasks);
    }
    await db.dependencies.where('projectId').equals(project.id).delete();
    if (dependencies.length > 0) {
      await db.dependencies.bulkPut(dependencies);
    }
  });
}

export async function deleteProjectSnapshot(projectId: string): Promise<void> {
  await db.transaction('rw', db.projects, db.tasks, db.dependencies, async () => {
    await db.projects.delete(projectId);
    await db.tasks.where('projectId').equals(projectId).delete();
    await db.dependencies.where('projectId').equals(projectId).delete();
  });
}
