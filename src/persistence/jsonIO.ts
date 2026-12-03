import {
  DEFAULT_PROJECT_SETTINGS,
  type Dependency,
  type Member,
  type Project,
  type ProjectSnapshot,
  type Task,
} from '../domain/types';
import { isValidISODate, todayISODate } from '../domain/dateUtils';
import { generateId } from '../domain/id';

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
  const newProjectId = generateId('proj');
  const today = todayISODate();

  const memberIdMap = new Map<string, string>();
  const rawMembers = Array.isArray(data.project.members) ? data.project.members : [];
  const members: Member[] = rawMembers.map((m, idx) => {
    const newId = generateId('mem');
    memberIdMap.set(m.id ?? String(idx), newId);
    return {
      id: newId,
      name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : `メンバー${idx + 1}`,
      color: typeof m.color === 'string' ? m.color : '#4f46e5',
      leaves: Array.isArray(m.leaves)
        ? m.leaves
            .filter((lv) => lv && isValidISODate(lv.startDate) && isValidISODate(lv.endDate))
            .map((lv) => ({
              id: generateId('lv'),
              startDate: lv.startDate,
              endDate: lv.endDate,
              label: typeof lv.label === 'string' ? lv.label : '個別休暇',
            }))
        : [],
      dailyCapacityHours:
        typeof m.dailyCapacityHours === 'number' ? m.dailyCapacityHours : undefined,
      role: typeof m.role === 'string' ? m.role : undefined,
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
    calendar: data.project.calendar
      ? {
          workdays: Array.isArray(data.project.calendar.workdays)
            ? data.project.calendar.workdays
            : DEFAULT_PROJECT_SETTINGS.workdays,
          skipJapaneseHolidays: Boolean(data.project.calendar.skipJapaneseHolidays),
          exceptions: Array.isArray(data.project.calendar.exceptions)
            ? data.project.calendar.exceptions.filter((ex) => ex && isValidISODate(ex.date))
            : [],
        }
      : undefined,
    members,
    customFieldDefs: Array.isArray(data.project.customFieldDefs)
      ? data.project.customFieldDefs
      : [],
    savedViews: Array.isArray(data.project.savedViews) ? data.project.savedViews : [],
    createdAt: now,
    updatedAt: now,
  };

  const taskIdMap = new Map<string, string>();
  for (const rawTask of data.tasks) {
    if (rawTask && typeof rawTask.id === 'string') {
      taskIdMap.set(rawTask.id, generateId('t'));
    }
  }

  const tasks: Task[] = data.tasks.map((rawTask, idx) => {
    const newId = taskIdMap.get(rawTask.id) ?? generateId('t');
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
      actualStartDate:
        rawTask.actualStartDate && isValidISODate(rawTask.actualStartDate)
          ? rawTask.actualStartDate
          : undefined,
      actualEndDate:
        rawTask.actualEndDate && isValidISODate(rawTask.actualEndDate)
          ? rawTask.actualEndDate
          : undefined,
      pinned: Boolean(rawTask.pinned),
      customFields:
        rawTask.customFields && typeof rawTask.customFields === 'object'
          ? { ...rawTask.customFields }
          : {},
    };
  });

  const rawDeps = Array.isArray(data.dependencies) ? data.dependencies : [];
  const dependencies: Dependency[] = [];
  for (const dep of rawDeps) {
    const fromTaskId = taskIdMap.get(dep.fromTaskId);
    const toTaskId = taskIdMap.get(dep.toTaskId);
    if (!fromTaskId || !toTaskId || fromTaskId === toTaskId) continue;
    dependencies.push({
      id: generateId('dep'),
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
