import {
  DEFAULT_PROJECT_SETTINGS,
  type Dependency,
  type Member,
  type Project,
  type ProjectSnapshot,
  type Task,
} from '../domain/types';
import { isValidISODate, todayISODate } from '../domain/dateUtils';

export interface GunttJsonExport {
  schemaVersion: 1;
  exportedAt: string;
  project: Project;
  tasks: Task[];
  dependencies: Dependency[];
}

export function serializeProjectToJson(snapshot: ProjectSnapshot): string {
  const payload: GunttJsonExport = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    project: snapshot.project,
    tasks: snapshot.tasks,
    dependencies: snapshot.dependencies,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseProjectFromJson(raw: string): ProjectSnapshot {
  const data = JSON.parse(raw) as Partial<GunttJsonExport>;
  if (!data || typeof data !== 'object' || !data.project || !Array.isArray(data.tasks)) {
    throw new Error('有効な Guntt JSON ファイルではありません。');
  }

  const now = Date.now();
  const newProjectId = `proj-${crypto.randomUUID().slice(0, 8)}`;
  const today = todayISODate();

  const memberIdMap = new Map<string, string>();
  const rawMembers = Array.isArray(data.project.members) ? data.project.members : [];
  const members: Member[] = rawMembers.map((m, idx) => {
    const newId = `mem-${crypto.randomUUID().slice(0, 8)}`;
    memberIdMap.set(m.id ?? String(idx), newId);
    return {
      id: newId,
      name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : `メンバー${idx + 1}`,
      color: typeof m.color === 'string' ? m.color : '#4f46e5',
    };
  });

  const project: Project = {
    id: newProjectId,
    name:
      typeof data.project.name === 'string' && data.project.name.trim()
        ? `${data.project.name.trim()} (インポート)`
        : 'インポートされたプロジェクト',
    description: typeof data.project.description === 'string' ? data.project.description : '',
    settings: {
      ...DEFAULT_PROJECT_SETTINGS,
      ...(data.project.settings ?? {}),
    },
    members,
    createdAt: now,
    updatedAt: now,
  };

  const taskIdMap = new Map<string, string>();
  for (const rawTask of data.tasks) {
    if (rawTask && typeof rawTask.id === 'string') {
      taskIdMap.set(rawTask.id, `t-${crypto.randomUUID().slice(0, 8)}`);
    }
  }

  const tasks: Task[] = data.tasks.map((rawTask, idx) => {
    const newId = taskIdMap.get(rawTask.id) ?? `t-${crypto.randomUUID().slice(0, 8)}`;
    const startDate = isValidISODate(rawTask.startDate) ? rawTask.startDate : today;
    const endDate = isValidISODate(rawTask.endDate) ? rawTask.endDate : startDate;
    const type =
      rawTask.type === 'milestone' || rawTask.type === 'summary' ? rawTask.type : 'task';

    return {
      id: newId,
      projectId: newProjectId,
      parentId: rawTask.parentId ? (taskIdMap.get(rawTask.parentId) ?? null) : null,
      order: typeof rawTask.order === 'number' ? rawTask.order : idx,
      type,
      title: typeof rawTask.title === 'string' && rawTask.title.trim() ? rawTask.title : '無題のタスク',
      startDate,
      endDate: type === 'milestone' ? startDate : endDate,
      progress:
        typeof rawTask.progress === 'number'
          ? Math.max(0, Math.min(100, Math.round(rawTask.progress)))
          : 0,
      assigneeIds: Array.isArray(rawTask.assigneeIds)
        ? rawTask.assigneeIds
            .map((id) => memberIdMap.get(id))
            .filter((v): v is string => Boolean(v))
        : [],
      color: typeof rawTask.color === 'string' ? rawTask.color : undefined,
      notes: typeof rawTask.notes === 'string' ? rawTask.notes : '',
      collapsed: Boolean(rawTask.collapsed),
      baselineStartDate:
        rawTask.baselineStartDate && isValidISODate(rawTask.baselineStartDate)
          ? rawTask.baselineStartDate
          : undefined,
      baselineEndDate:
        rawTask.baselineEndDate && isValidISODate(rawTask.baselineEndDate)
          ? rawTask.baselineEndDate
          : undefined,
    };
  });

  const rawDeps = Array.isArray(data.dependencies) ? data.dependencies : [];
  const dependencies: Dependency[] = [];
  for (const dep of rawDeps) {
    const fromTaskId = taskIdMap.get(dep.fromTaskId);
    const toTaskId = taskIdMap.get(dep.toTaskId);
    if (!fromTaskId || !toTaskId || fromTaskId === toTaskId) continue;
    dependencies.push({
      id: `dep-${crypto.randomUUID().slice(0, 8)}`,
      projectId: newProjectId,
      fromTaskId,
      toTaskId,
      type: dep.type === 'SS' || dep.type === 'FF' || dep.type === 'SF' ? dep.type : 'FS',
      lagDays: typeof dep.lagDays === 'number' ? dep.lagDays : 0,
    });
  }

  return { project, tasks, dependencies };
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
