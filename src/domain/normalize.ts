import {
  DEFAULT_PROJECT_CALENDAR,
  DEFAULT_PROJECT_SETTINGS,
  type Project,
  type ProjectCalendar,
  type ProjectSnapshot,
  type Task,
} from './types';

/**
 * 既存プロジェクト・スナップショットを最新スキーマへ非破壊的に正規化する
 */
export function normalizeProject(project: Project): Project {
  const settings = {
    ...DEFAULT_PROJECT_SETTINGS,
    ...project.settings,
  };

  const calendar: ProjectCalendar = {
    workdays: project.calendar?.workdays ?? settings.workdays ?? DEFAULT_PROJECT_CALENDAR.workdays,
    skipJapaneseHolidays:
      project.calendar?.skipJapaneseHolidays ?? settings.skipHolidays ?? true,
    exceptions: Array.isArray(project.calendar?.exceptions)
      ? project.calendar!.exceptions
      : [],
  };

  // settings と calendar の基本値を同期
  settings.workdays = [...calendar.workdays];
  settings.skipHolidays = calendar.skipJapaneseHolidays;

  const members = (project.members ?? []).map((m) => ({
    ...m,
    leaves: Array.isArray(m.leaves) ? m.leaves : [],
  }));

  const customFieldDefs = Array.isArray(project.customFieldDefs)
    ? project.customFieldDefs.map((def, idx) => ({
        ...def,
        order: typeof def.order === 'number' ? def.order : idx,
      }))
    : [];

  const savedViews = Array.isArray(project.savedViews) ? project.savedViews : [];

  return {
    ...project,
    settings,
    calendar,
    members,
    customFieldDefs,
    savedViews,
  };
}

export function normalizeTask(task: Task): Task {
  return {
    ...task,
    customFields: task.customFields ? { ...task.customFields } : {},
    pinned: Boolean(task.pinned),
  };
}

export function normalizeProjectSnapshot(snapshot: ProjectSnapshot): ProjectSnapshot {
  return {
    project: normalizeProject(snapshot.project),
    tasks: snapshot.tasks.map(normalizeTask),
    dependencies: snapshot.dependencies,
  };
}
