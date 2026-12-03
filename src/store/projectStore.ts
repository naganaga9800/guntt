import { create } from 'zustand';
import { produce } from 'immer';
import {
  DEFAULT_PROJECT_CALENDAR,
  DEFAULT_PROJECT_SETTINGS,
  TASK_COLORS,
  type CalendarException,
  type CustomFieldDefinition,
  type CustomFieldValue,
  type Dependency,
  type DependencyType,
  type ISODate,
  type Member,
  type MemberLeave,
  type Project,
  type ProjectSettings,
  type ProjectSnapshot,
  type SavedView,
  type Task,
  type TaskType,
} from '../domain/types';
import {
  addDaysISO,
  diffDaysISO,
  fromDayIndex,
  snapForwardToWorkday,
  todayISODate,
  toDayIndex,
} from '../domain/dateUtils';
import {
  buildChildrenMap,
  computeRollups,
  getDescendantIds,
  normalizeSiblingOrders,
} from '../domain/wbs';
import { cascadeSchedule, wouldCreateCycle } from '../domain/scheduler';
import { createSampleProject } from '../domain/sampleData';
import { generateId, safeDeepClone } from '../domain/id';
import { normalizeProjectSnapshot } from '../domain/normalize';
import {
  deleteProjectSnapshot,
  listProjects,
  loadProjectSnapshot,
  saveProjectSnapshot,
} from '../persistence/db';

interface HistoryEntry {
  project: Project;
  tasks: Task[];
  dependencies: Dependency[];
}

const MAX_HISTORY = 80;
const LAST_PROJECT_KEY = 'guntt_last_project_id';

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist(
  get: () => ProjectStoreState,
  set: (partial: Partial<ProjectStoreState>) => void
) {
  set({ saveStatus: 'saving' });
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const { currentProject, tasks, dependencies } = get();
    if (!currentProject) return;
    try {
      const updatedProject: Project = { ...currentProject, updatedAt: Date.now() };
      await saveProjectSnapshot({
        project: updatedProject,
        tasks,
        dependencies,
      });
      const projects = await listProjects();
      set({ projects, saveStatus: 'saved' });
    } catch (err) {
      console.error('Failed to persist to IndexedDB:', err);
      set({ saveStatus: 'error' });
    }
  }, 250);
}

function cloneEntry(project: Project, tasks: Task[], dependencies: Dependency[]): HistoryEntry {
  return {
    project: safeDeepClone(project),
    tasks: safeDeepClone(tasks),
    dependencies: safeDeepClone(dependencies),
  };
}

export interface AddTaskOptions {
  afterTaskId?: string | null;
  parentId?: string | null;
  title?: string;
  type?: TaskType;
  startDate?: string;
  endDate?: string;
  progress?: number;
  assigneeIds?: string[];
  notes?: string;
}

export interface ProjectStoreState {
  projects: Project[];
  currentProject: Project | null;
  tasks: Task[];
  dependencies: Dependency[];
  historyPast: HistoryEntry[];
  historyFuture: HistoryEntry[];
  saveStatus: 'saved' | 'saving' | 'error';
  isInitialized: boolean;

  init: () => Promise<void>;
  switchProject: (projectId: string) => Promise<void>;
  createProject: (name: string, description: string, withStarterTasks?: boolean) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  importSnapshot: (snapshot: ProjectSnapshot) => Promise<void>;

  updateProjectMeta: (patch: Partial<Pick<Project, 'name' | 'description'>>) => void;
  updateProjectSettings: (patch: Partial<ProjectSettings>) => void;

  // 細かなカレンダー（M6）
  addCalendarExceptionRange: (
    startDate: ISODate,
    endDate: ISODate,
    kind: CalendarException['kind'],
    label: string
  ) => number;
  removeCalendarException: (date: ISODate) => void;
  addMemberLeave: (
    memberId: string,
    startDate: ISODate,
    endDate: ISODate,
    label?: string
  ) => MemberLeave | null;
  removeMemberLeave: (memberId: string, leaveId: string) => void;

  // メンバー管理
  addMember: (name: string, color?: string) => Member | null;
  updateMember: (memberId: string, patch: Partial<Pick<Member, 'name' | 'color' | 'dailyCapacityHours' | 'role'>>) => void;
  removeMember: (memberId: string) => void;

  // カスタム項目・保存ビュー（M5）
  addCustomFieldDef: (def: Omit<CustomFieldDefinition, 'id' | 'order'>) => CustomFieldDefinition | null;
  updateCustomFieldDef: (fieldId: string, patch: Partial<Omit<CustomFieldDefinition, 'id'>>) => void;
  deleteCustomFieldDef: (fieldId: string) => void;
  updateTaskCustomField: (taskId: string, fieldId: string, value: CustomFieldValue) => void;
  saveViewPreset: (view: Omit<SavedView, 'id'>) => SavedView | null;
  deleteViewPreset: (viewId: string) => void;

  // タスク操作
  addTask: (options?: AddTaskOptions) => Task | null;
  addTasksBatch: (items: AddTaskOptions[]) => Task[];
  updateTask: (
    taskId: string,
    patch: Partial<Omit<Task, 'id' | 'projectId'>>,
    options?: { recordHistory?: boolean; triggerCascade?: boolean }
  ) => void;
  commitHistorySnapshot: () => void;
  updateTasksBulk: (
    taskIds: string[],
    patch: Partial<Pick<Task, 'assigneeIds' | 'color' | 'progress' | 'pinned'>>
  ) => void;
  shiftTasksBulk: (taskIds: string[], deltaDays: number) => void;
  deleteTasks: (taskIds: string[]) => number;
  duplicateTasks: (taskIds: string[]) => string[];

  indentTask: (taskId: string) => boolean;
  outdentTask: (taskId: string) => boolean;
  moveTask: (dragId: string, targetId: string, position: 'before' | 'inside' | 'after') => boolean;
  toggleCollapse: (taskId: string) => void;
  setAllCollapsed: (collapsed: boolean) => void;

  // 依存関係
  addDependency: (
    fromTaskId: string,
    toTaskId: string,
    type?: DependencyType,
    lagDays?: number
  ) => { ok: boolean; error?: string; dependency?: Dependency };
  updateDependency: (
    depId: string,
    patch: Partial<Pick<Dependency, 'type' | 'lagDays'>>
  ) => void;
  deleteDependency: (depId: string) => void;

  // 予実ベースライン（M2）
  saveBaseline: (label?: string) => void;
  clearBaseline: () => void;

  undo: () => boolean;
  redo: () => boolean;
}

export const useProjectStore = create<ProjectStoreState>((set, get) => {
  const pushHistory = () => {
    const { currentProject, tasks, dependencies, historyPast } = get();
    if (!currentProject) return;
    const entry = cloneEntry(currentProject, tasks, dependencies);
    const nextPast = [...historyPast.slice(-(MAX_HISTORY - 1)), entry];
    set({ historyPast: nextPast, historyFuture: [] });
  };

  return {
    projects: [],
    currentProject: null,
    tasks: [],
    dependencies: [],
    historyPast: [],
    historyFuture: [],
    saveStatus: 'saved',
    isInitialized: false,

    init: async () => {
      if (get().isInitialized) return;
      try {
        let projects = await listProjects();
        if (projects.length === 0) {
          const sample = createSampleProject();
          await saveProjectSnapshot(sample);
          projects = await listProjects();
        }

        const lastId = localStorage.getItem(LAST_PROJECT_KEY);
        const targetId =
          lastId && projects.some((p) => p.id === lastId) ? lastId : projects[0].id;

        const rawSnap = await loadProjectSnapshot(targetId);
        if (rawSnap) {
          const snap = normalizeProjectSnapshot(rawSnap);
          set({
            projects,
            currentProject: snap.project,
            tasks: snap.tasks,
            dependencies: snap.dependencies,
            historyPast: [],
            historyFuture: [],
            isInitialized: true,
          });
          localStorage.setItem(LAST_PROJECT_KEY, targetId);
        } else {
          set({ projects, isInitialized: true });
        }
      } catch (err) {
        console.error('DB initialization error, falling back to in-memory sample:', err);
        const sample = normalizeProjectSnapshot(createSampleProject());
        set({
          projects: [sample.project],
          currentProject: sample.project,
          tasks: sample.tasks,
          dependencies: sample.dependencies,
          isInitialized: true,
        });
      }
    },

    switchProject: async (projectId) => {
      const rawSnap = await loadProjectSnapshot(projectId);
      if (!rawSnap) return;
      const snap = normalizeProjectSnapshot(rawSnap);
      localStorage.setItem(LAST_PROJECT_KEY, projectId);
      set({
        currentProject: snap.project,
        tasks: snap.tasks,
        dependencies: snap.dependencies,
        historyPast: [],
        historyFuture: [],
      });
    },

    createProject: async (name, description, withStarterTasks = true) => {
      const now = Date.now();
      const projectId = generateId('proj');
      const settings = { ...DEFAULT_PROJECT_SETTINGS };
      const calendar = { ...DEFAULT_PROJECT_CALENDAR, exceptions: [] };
      const start = snapForwardToWorkday(todayISODate(), settings, { calendar });
      const project: Project = {
        id: projectId,
        name: name.trim() || '新規プロジェクト',
        description: description.trim(),
        settings,
        calendar,
        members: [
          { id: generateId('mem', 6), name: '担当者 A', color: '#4f46e5', leaves: [] },
        ],
        customFieldDefs: [],
        savedViews: [],
        createdAt: now,
        updatedAt: now,
      };

      const tasks: Task[] = withStarterTasks
        ? [
            {
              id: generateId('t'),
              projectId,
              parentId: null,
              order: 0,
              type: 'task',
              title: 'キックオフ・目標設定',
              startDate: start,
              endDate: addDaysISO(start, 2),
              progress: 0,
              assigneeIds: [project.members[0].id],
              color: settings.defaultTaskColor,
              notes: '',
              collapsed: false,
              customFields: {},
            },
            {
              id: generateId('t'),
              projectId,
              parentId: null,
              order: 1,
              type: 'task',
              title: '実行タスク 1',
              startDate: addDaysISO(start, 3),
              endDate: addDaysISO(start, 7),
              progress: 0,
              assigneeIds: [],
              color: '#0891b2',
              notes: '',
              collapsed: false,
              customFields: {},
            },
          ]
        : [];

      const snapshot: ProjectSnapshot = { project, tasks, dependencies: [] };
      await saveProjectSnapshot(snapshot);
      const projects = await listProjects();
      localStorage.setItem(LAST_PROJECT_KEY, projectId);

      set({
        projects,
        currentProject: project,
        tasks,
        dependencies: [],
        historyPast: [],
        historyFuture: [],
      });
    },

    deleteProject: async (projectId) => {
      await deleteProjectSnapshot(projectId);
      let projects = await listProjects();
      if (projects.length === 0) {
        const sample = createSampleProject();
        await saveProjectSnapshot(sample);
        projects = await listProjects();
      }
      const nextId = projects[0].id;
      const rawSnap = await loadProjectSnapshot(nextId);
      localStorage.setItem(LAST_PROJECT_KEY, nextId);
      if (rawSnap) {
        const snap = normalizeProjectSnapshot(rawSnap);
        set({
          projects,
          currentProject: snap.project,
          tasks: snap.tasks,
          dependencies: snap.dependencies,
          historyPast: [],
          historyFuture: [],
        });
      }
    },

    importSnapshot: async (rawSnapshot) => {
      const snapshot = normalizeProjectSnapshot(rawSnapshot);
      await saveProjectSnapshot(snapshot);
      const projects = await listProjects();
      localStorage.setItem(LAST_PROJECT_KEY, snapshot.project.id);
      set({
        projects,
        currentProject: snapshot.project,
        tasks: snapshot.tasks,
        dependencies: snapshot.dependencies,
        historyPast: [],
        historyFuture: [],
      });
    },

    updateProjectMeta: (patch) => {
      const { currentProject } = get();
      if (!currentProject) return;
      pushHistory();
      set({
        currentProject: { ...currentProject, ...patch, updatedAt: Date.now() },
      });
      schedulePersist(get, set);
    },

    updateProjectSettings: (patch) => {
      const { currentProject } = get();
      if (!currentProject) return;
      pushHistory();
      const nextSettings = { ...currentProject.settings, ...patch };
      const curCal = currentProject.calendar ?? {
        ...DEFAULT_PROJECT_CALENDAR,
        exceptions: [],
      };
      const nextCalendar = {
        ...curCal,
        workdays: patch.workdays ?? curCal.workdays,
        skipJapaneseHolidays: patch.skipHolidays ?? curCal.skipJapaneseHolidays,
      };
      const nextProject: Project = {
        ...currentProject,
        settings: nextSettings,
        calendar: nextCalendar,
        updatedAt: Date.now(),
      };
      set({ currentProject: nextProject });
      schedulePersist(get, set);
    },

    addCalendarExceptionRange: (startDate, endDate, kind, label) => {
      const { currentProject } = get();
      if (!currentProject) return 0;
      const s = toDayIndex(startDate);
      const e = Math.max(s, toDayIndex(endDate));
      const daysCount = Math.min(60, e - s + 1);
      if (daysCount <= 0) return 0;

      pushHistory();
      const curCal = currentProject.calendar ?? {
        ...DEFAULT_PROJECT_CALENDAR,
        workdays: currentProject.settings.workdays,
        skipJapaneseHolidays: currentProject.settings.skipHolidays,
        exceptions: [],
      };
      const byDate = new Map(curCal.exceptions.map((ex) => [ex.date, ex]));
      const cleanLabel = label.trim() || (kind === 'workday' ? '特別稼働日' : '特別休業日');

      for (let i = 0; i < daysCount; i++) {
        const d = fromDayIndex(s + i);
        byDate.set(d, { date: d, kind, label: cleanLabel });
      }

      const nextExceptions = Array.from(byDate.values()).sort((a, b) =>
        a.date.localeCompare(b.date)
      );

      set({
        currentProject: {
          ...currentProject,
          calendar: { ...curCal, exceptions: nextExceptions },
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
      return daysCount;
    },

    removeCalendarException: (date) => {
      const { currentProject } = get();
      if (!currentProject?.calendar) return;
      pushHistory();
      set({
        currentProject: {
          ...currentProject,
          calendar: {
            ...currentProject.calendar,
            exceptions: currentProject.calendar.exceptions.filter((ex) => ex.date !== date),
          },
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
    },

    addMemberLeave: (memberId, startDate, endDate, label) => {
      const { currentProject } = get();
      if (!currentProject) return null;
      const s = toDayIndex(startDate);
      const e = Math.max(s, toDayIndex(endDate));
      const leave: MemberLeave = {
        id: generateId('lv'),
        startDate: fromDayIndex(s),
        endDate: fromDayIndex(e),
        label: label?.trim() || '個別休暇',
      };
      pushHistory();
      set({
        currentProject: {
          ...currentProject,
          members: currentProject.members.map((m) =>
            m.id === memberId
              ? {
                  ...m,
                  leaves: [...(m.leaves ?? []), leave].sort((a, b) =>
                    a.startDate.localeCompare(b.startDate)
                  ),
                }
              : m
          ),
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
      return leave;
    },

    removeMemberLeave: (memberId, leaveId) => {
      const { currentProject } = get();
      if (!currentProject) return;
      pushHistory();
      set({
        currentProject: {
          ...currentProject,
          members: currentProject.members.map((m) =>
            m.id === memberId
              ? { ...m, leaves: (m.leaves ?? []).filter((lv) => lv.id !== leaveId) }
              : m
          ),
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
    },

    addMember: (name, color) => {
      const { currentProject } = get();
      const trimmed = name.trim();
      if (!currentProject || !trimmed) return null;
      pushHistory();
      const member: Member = {
        id: generateId('mem'),
        name: trimmed,
        color: color || TASK_COLORS[currentProject.members.length % TASK_COLORS.length],
        leaves: [],
      };
      set({
        currentProject: {
          ...currentProject,
          members: [...currentProject.members, member],
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
      return member;
    },

    updateMember: (memberId, patch) => {
      const { currentProject } = get();
      if (!currentProject) return;
      pushHistory();
      set({
        currentProject: {
          ...currentProject,
          members: currentProject.members.map((m) =>
            m.id === memberId ? { ...m, ...patch } : m
          ),
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
    },

    removeMember: (memberId) => {
      const { currentProject, tasks } = get();
      if (!currentProject) return;
      pushHistory();
      set({
        currentProject: {
          ...currentProject,
          members: currentProject.members.filter((m) => m.id !== memberId),
          updatedAt: Date.now(),
        },
        tasks: tasks.map((t) =>
          t.assigneeIds.includes(memberId)
            ? { ...t, assigneeIds: t.assigneeIds.filter((id) => id !== memberId) }
            : t
        ),
      });
      schedulePersist(get, set);
    },

    addCustomFieldDef: (defInput) => {
      const { currentProject } = get();
      const name = defInput.name.trim();
      if (!currentProject || !name) return null;
      pushHistory();
      const defs = currentProject.customFieldDefs ?? [];
      const created: CustomFieldDefinition = {
        ...defInput,
        id: generateId('cf'),
        name,
        order: defs.length,
      };
      set({
        currentProject: {
          ...currentProject,
          customFieldDefs: [...defs, created],
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
      return created;
    },

    updateCustomFieldDef: (fieldId, patch) => {
      const { currentProject } = get();
      if (!currentProject) return;
      pushHistory();
      const defs = currentProject.customFieldDefs ?? [];
      set({
        currentProject: {
          ...currentProject,
          customFieldDefs: defs.map((d) => (d.id === fieldId ? { ...d, ...patch } : d)),
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
    },

    deleteCustomFieldDef: (fieldId) => {
      const { currentProject, tasks } = get();
      if (!currentProject) return;
      pushHistory();
      const defs = (currentProject.customFieldDefs ?? []).filter((d) => d.id !== fieldId);
      const cleanedTasks = tasks.map((t) => {
        if (!t.customFields || !(fieldId in t.customFields)) return t;
        const nextCf = { ...t.customFields };
        delete nextCf[fieldId];
        return { ...t, customFields: nextCf };
      });
      set({
        currentProject: {
          ...currentProject,
          customFieldDefs: defs,
          updatedAt: Date.now(),
        },
        tasks: cleanedTasks,
      });
      schedulePersist(get, set);
    },

    updateTaskCustomField: (taskId, fieldId, value) => {
      const { currentProject, tasks } = get();
      if (!currentProject) return;
      pushHistory();
      set({
        tasks: tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                customFields: {
                  ...(t.customFields ?? {}),
                  [fieldId]: value,
                },
              }
            : t
        ),
      });
      schedulePersist(get, set);
    },

    saveViewPreset: (viewInput) => {
      const { currentProject } = get();
      if (!currentProject) return null;
      const name = viewInput.name.trim();
      if (!name) return null;
      pushHistory();
      const created: SavedView = {
        ...viewInput,
        id: generateId('vw'),
        name,
      };
      set({
        currentProject: {
          ...currentProject,
          savedViews: [...(currentProject.savedViews ?? []), created],
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
      return created;
    },

    deleteViewPreset: (viewId) => {
      const { currentProject } = get();
      if (!currentProject) return;
      pushHistory();
      set({
        currentProject: {
          ...currentProject,
          savedViews: (currentProject.savedViews ?? []).filter((v) => v.id !== viewId),
          updatedAt: Date.now(),
        },
      });
      schedulePersist(get, set);
    },

    addTask: (options = {}) => {
      const { currentProject, tasks } = get();
      if (!currentProject) return null;
      pushHistory();

      let parentId: string | null = options.parentId ?? null;
      let insertOrder = tasks.length;
      let baseStart =
        options.startDate ??
        snapForwardToWorkday(todayISODate(), currentProject.settings, {
          calendar: currentProject.calendar,
        });

      if (options.afterTaskId) {
        const refTask = tasks.find((t) => t.id === options.afterTaskId);
        if (refTask) {
          parentId = options.parentId !== undefined ? options.parentId : refTask.parentId;
          insertOrder = refTask.order + 0.5;
          if (!options.startDate) {
            baseStart = refTask.startDate;
          }
        }
      } else if (parentId) {
        const siblings = tasks.filter((t) => t.parentId === parentId);
        insertOrder = siblings.length;
        const parent = tasks.find((t) => t.id === parentId);
        if (parent && !options.startDate) {
          baseStart = parent.startDate;
        }
      }

      const type: TaskType = options.type ?? 'task';
      const endDate =
        type === 'milestone' ? baseStart : options.endDate ?? addDaysISO(baseStart, 2);

      const newTask: Task = {
        id: generateId('t'),
        projectId: currentProject.id,
        parentId,
        order: insertOrder,
        type,
        title: options.title ?? (type === 'milestone' ? '新しいマイルストーン' : '新しいタスク'),
        startDate: baseStart,
        endDate,
        progress: options.progress ?? 0,
        assigneeIds: options.assigneeIds ?? [],
        color: currentProject.settings.defaultTaskColor,
        notes: options.notes ?? '',
        collapsed: false,
        customFields: {},
      };

      const updated = normalizeSiblingOrders(
        [...tasks, newTask].map((t) =>
          t.id === parentId ? { ...t, collapsed: false } : t
        )
      );

      set({ tasks: updated });
      schedulePersist(get, set);
      return newTask;
    },

    addTasksBatch: (items) => {
      const { currentProject, tasks } = get();
      if (!currentProject || items.length === 0) return [];
      pushHistory();

      const defaultStart = snapForwardToWorkday(todayISODate(), currentProject.settings, {
        calendar: currentProject.calendar,
      });

      const created: Task[] = [];
      let baseOrder = tasks.length;
      let sharedParent: string | null = null;

      if (items[0].afterTaskId) {
        const ref = tasks.find((t) => t.id === items[0].afterTaskId);
        if (ref) {
          sharedParent = items[0].parentId !== undefined ? items[0].parentId : ref.parentId;
          baseOrder = ref.order + 0.1;
        }
      }

      items.forEach((opt, idx) => {
        const type: TaskType = opt.type ?? 'task';
        const startDate = opt.startDate ?? defaultStart;
        const endDate =
          type === 'milestone' ? startDate : opt.endDate ?? addDaysISO(startDate, 2);
        created.push({
          id: generateId('t'),
          projectId: currentProject.id,
          parentId: opt.parentId !== undefined ? opt.parentId : sharedParent,
          order: baseOrder + idx * 0.01,
          type,
          title: opt.title?.trim() || '新しいタスク',
          startDate,
          endDate,
          progress: opt.progress ?? 0,
          assigneeIds: opt.assigneeIds ?? [],
          color: currentProject.settings.defaultTaskColor,
          notes: opt.notes ?? '',
          collapsed: false,
          customFields: {},
        });
      });

      const updated = normalizeSiblingOrders([...tasks, ...created]);
      set({ tasks: updated });
      schedulePersist(get, set);
      return created;
    },

    commitHistorySnapshot: () => {
      pushHistory();
    },

    updateTask: (taskId, patch, options = {}) => {
      const { currentProject, tasks, dependencies } = get();
      if (!currentProject) return;
      const recordHistory = options.recordHistory ?? true;
      const triggerCascade = options.triggerCascade ?? true;

      if (recordHistory) pushHistory();

      const today = todayISODate();

      let nextTasks = produce(tasks, (draft) => {
        const target = draft.find((t) => t.id === taskId);
        if (!target) return;
        const prevProgress = target.progress;
        Object.assign(target, patch);

        if (target.type === 'milestone') {
          target.endDate = target.startDate;
        } else if (toDayIndex(target.endDate) < toDayIndex(target.startDate)) {
          if (patch.startDate && !patch.endDate) {
            target.endDate = target.startDate;
          } else {
            target.startDate = target.endDate;
          }
        }

        if (patch.progress !== undefined) {
          target.progress = Math.max(0, Math.min(100, Math.round(target.progress)));
          // 予実入力省力化: 進捗着手/完了時に実績日が未設定なら自動記録
          if (prevProgress === 0 && target.progress > 0 && !target.actualStartDate && patch.actualStartDate === undefined) {
            target.actualStartDate = today;
          }
          if (target.progress >= 100 && !target.actualEndDate && patch.actualEndDate === undefined) {
            target.actualEndDate = today;
          }
        }
      });

      const dateChanged =
        patch.startDate !== undefined ||
        patch.endDate !== undefined ||
        patch.type !== undefined ||
        patch.assigneeIds !== undefined ||
        patch.constraintType !== undefined ||
        patch.constraintDate !== undefined;
      if (triggerCascade && dateChanged && currentProject.settings.autoSchedule) {
        nextTasks = cascadeSchedule(nextTasks, dependencies, [taskId], currentProject.settings, {
          calendar: currentProject.calendar,
          members: currentProject.members,
        });
      }

      set({ tasks: nextTasks });
      schedulePersist(get, set);
    },

    updateTasksBulk: (taskIds, patch) => {
      const { currentProject, tasks } = get();
      if (!currentProject || taskIds.length === 0) return;
      pushHistory();
      const idSet = new Set(taskIds);
      const nextTasks = tasks.map((t) =>
        idSet.has(t.id)
          ? {
              ...t,
              ...patch,
              progress:
                patch.progress !== undefined
                  ? Math.max(0, Math.min(100, Math.round(patch.progress)))
                  : t.progress,
            }
          : t
      );
      set({ tasks: nextTasks });
      schedulePersist(get, set);
    },

    shiftTasksBulk: (taskIds, deltaDays) => {
      const { currentProject, tasks, dependencies } = get();
      if (!currentProject || taskIds.length === 0 || deltaDays === 0) return;
      pushHistory();

      const rollups = computeRollups(tasks);
      const targetLeaves = new Set<string>();
      for (const id of taskIds) {
        if (rollups.get(id)?.hasChildren) {
          for (const descId of getDescendantIds(tasks, id)) {
            if (!rollups.get(descId)?.hasChildren) targetLeaves.add(descId);
          }
        } else {
          targetLeaves.add(id);
        }
      }

      let nextTasks = tasks.map((t) => {
        if (!targetLeaves.has(t.id)) return t;
        const nextStart = addDaysISO(t.startDate, deltaDays);
        const nextEnd = t.type === 'milestone' ? nextStart : addDaysISO(t.endDate, deltaDays);
        return { ...t, startDate: nextStart, endDate: nextEnd };
      });

      if (currentProject.settings.autoSchedule) {
        nextTasks = cascadeSchedule(
          nextTasks,
          dependencies,
          Array.from(targetLeaves),
          currentProject.settings,
          {
            calendar: currentProject.calendar,
            members: currentProject.members,
          }
        );
      }

      set({ tasks: nextTasks });
      schedulePersist(get, set);
    },

    deleteTasks: (taskIds) => {
      const { currentProject, tasks, dependencies } = get();
      if (!currentProject || taskIds.length === 0) return 0;

      const toDelete = new Set<string>();
      for (const id of taskIds) {
        toDelete.add(id);
        for (const desc of getDescendantIds(tasks, id)) {
          toDelete.add(desc);
        }
      }

      if (toDelete.size === 0) return 0;
      pushHistory();

      const remainingTasks = normalizeSiblingOrders(tasks.filter((t) => !toDelete.has(t.id)));
      const remainingDeps = dependencies.filter(
        (d) => !toDelete.has(d.fromTaskId) && !toDelete.has(d.toTaskId)
      );

      set({ tasks: remainingTasks, dependencies: remainingDeps });
      schedulePersist(get, set);
      return toDelete.size;
    },

    duplicateTasks: (taskIds) => {
      const { currentProject, tasks } = get();
      if (!currentProject || taskIds.length === 0) return [];
      pushHistory();

      const createdIds: string[] = [];
      const extra: Task[] = [];

      for (const id of taskIds) {
        const orig = tasks.find((t) => t.id === id);
        if (!orig) continue;
        const newId = generateId('t');
        createdIds.push(newId);
        extra.push({
          ...orig,
          id: newId,
          title: `${orig.title} (コピー)`,
          order: orig.order + 0.5,
          customFields: orig.customFields ? { ...orig.customFields } : {},
        });
      }

      const nextTasks = normalizeSiblingOrders([...tasks, ...extra]);
      set({ tasks: nextTasks });
      schedulePersist(get, set);
      return createdIds;
    },

    indentTask: (taskId) => {
      const { tasks } = get();
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return false;

      const childrenMap = buildChildrenMap(tasks);
      const siblings = childrenMap.get(target.parentId ?? null) ?? [];
      const idx = siblings.findIndex((s) => s.id === taskId);
      if (idx <= 0) return false;

      const newParent = siblings[idx - 1];
      const newSiblings = childrenMap.get(newParent.id) ?? [];

      pushHistory();
      const nextTasks = normalizeSiblingOrders(
        tasks.map((t) => {
          if (t.id === taskId) {
            return { ...t, parentId: newParent.id, order: newSiblings.length };
          }
          if (t.id === newParent.id) {
            return { ...t, collapsed: false };
          }
          return t;
        })
      );

      set({ tasks: nextTasks });
      schedulePersist(get, set);
      return true;
    },

    outdentTask: (taskId) => {
      const { tasks } = get();
      const target = tasks.find((t) => t.id === taskId);
      if (!target || !target.parentId) return false;

      const parent = tasks.find((t) => t.id === target.parentId);
      if (!parent) return false;

      pushHistory();
      const nextTasks = normalizeSiblingOrders(
        tasks.map((t) =>
          t.id === taskId
            ? { ...t, parentId: parent.parentId, order: parent.order + 0.5 }
            : t
        )
      );

      set({ tasks: nextTasks });
      schedulePersist(get, set);
      return true;
    },

    moveTask: (dragId, targetId, position) => {
      if (dragId === targetId) return false;
      const { tasks } = get();
      const dragTask = tasks.find((t) => t.id === dragId);
      const targetTask = tasks.find((t) => t.id === targetId);
      if (!dragTask || !targetTask) return false;

      const descendants = getDescendantIds(tasks, dragId);
      if (descendants.has(targetId)) return false;

      pushHistory();

      let newParentId: string | null;
      let newOrder: number;

      if (position === 'inside') {
        newParentId = targetTask.id;
        const targetChildren = tasks.filter((t) => t.parentId === targetTask.id);
        newOrder = targetChildren.length;
      } else {
        newParentId = targetTask.parentId;
        newOrder = position === 'before' ? targetTask.order - 0.5 : targetTask.order + 0.5;
      }

      const nextTasks = normalizeSiblingOrders(
        tasks.map((t) => {
          if (t.id === dragId) {
            return { ...t, parentId: newParentId, order: newOrder };
          }
          if (position === 'inside' && t.id === targetId) {
            return { ...t, collapsed: false };
          }
          return t;
        })
      );

      set({ tasks: nextTasks });
      schedulePersist(get, set);
      return true;
    },

    toggleCollapse: (taskId) => {
      set((s) => ({
        tasks: s.tasks.map((t) =>
          t.id === taskId ? { ...t, collapsed: !t.collapsed } : t
        ),
      }));
      schedulePersist(get, set);
    },

    setAllCollapsed: (collapsed) => {
      set((s) => ({
        tasks: s.tasks.map((t) => ({ ...t, collapsed })),
      }));
      schedulePersist(get, set);
    },

    addDependency: (fromTaskId, toTaskId, type = 'FS', lagDays = 0) => {
      const { currentProject, tasks, dependencies } = get();
      if (!currentProject) return { ok: false, error: 'プロジェクトが開かれていません。' };
      if (fromTaskId === toTaskId) {
        return { ok: false, error: '同じタスク同士は接続できません。' };
      }

      const exists = dependencies.some(
        (d) => d.fromTaskId === fromTaskId && d.toTaskId === toTaskId
      );
      if (exists) {
        return { ok: false, error: 'この依存関係はすでに存在します。' };
      }

      if (wouldCreateCycle(dependencies, fromTaskId, toTaskId)) {
        return { ok: false, error: '循環参照になるため依存関係を追加できません。' };
      }

      pushHistory();
      const dep: Dependency = {
        id: generateId('dep'),
        projectId: currentProject.id,
        fromTaskId,
        toTaskId,
        type,
        lagDays,
      };

      const nextDeps = [...dependencies, dep];
      let nextTasks = tasks;
      if (currentProject.settings.autoSchedule) {
        nextTasks = cascadeSchedule(tasks, nextDeps, [fromTaskId], currentProject.settings, {
          calendar: currentProject.calendar,
          members: currentProject.members,
        });
      }

      set({ dependencies: nextDeps, tasks: nextTasks });
      schedulePersist(get, set);
      return { ok: true, dependency: dep };
    },

    updateDependency: (depId, patch) => {
      const { currentProject, tasks, dependencies } = get();
      if (!currentProject) return;
      const target = dependencies.find((d) => d.id === depId);
      if (!target) return;

      pushHistory();
      const nextDeps = dependencies.map((d) => (d.id === depId ? { ...d, ...patch } : d));
      let nextTasks = tasks;
      if (currentProject.settings.autoSchedule) {
        nextTasks = cascadeSchedule(
          tasks,
          nextDeps,
          [target.fromTaskId],
          currentProject.settings,
          {
            calendar: currentProject.calendar,
            members: currentProject.members,
          }
        );
      }

      set({ dependencies: nextDeps, tasks: nextTasks });
      schedulePersist(get, set);
    },

    deleteDependency: (depId) => {
      const { dependencies } = get();
      if (!dependencies.some((d) => d.id === depId)) return;
      pushHistory();
      set({ dependencies: dependencies.filter((d) => d.id !== depId) });
      schedulePersist(get, set);
    },

    saveBaseline: (label) => {
      const { currentProject, tasks } = get();
      if (!currentProject) return;
      pushHistory();
      const rollups = computeRollups(tasks);
      const nextTasks = tasks.map((t) => {
        const r = rollups.get(t.id);
        return {
          ...t,
          baselineStartDate: r?.startDate ?? t.startDate,
          baselineEndDate: r?.endDate ?? t.endDate,
        };
      });
      const nextProject: Project = {
        ...currentProject,
        settings: {
          ...currentProject.settings,
          baselineCapturedAt: Date.now(),
          baselineLabel: label?.trim() || currentProject.settings.baselineLabel || '承認計画',
        },
        updatedAt: Date.now(),
      };
      set({ currentProject: nextProject, tasks: nextTasks });
      schedulePersist(get, set);
    },

    clearBaseline: () => {
      const { currentProject, tasks } = get();
      if (!currentProject) return;
      pushHistory();
      const nextTasks = tasks.map((t) => ({
        ...t,
        baselineStartDate: undefined,
        baselineEndDate: undefined,
      }));
      const nextProject: Project = {
        ...currentProject,
        settings: {
          ...currentProject.settings,
          baselineCapturedAt: undefined,
          baselineLabel: undefined,
        },
        updatedAt: Date.now(),
      };
      set({ currentProject: nextProject, tasks: nextTasks });
      schedulePersist(get, set);
    },

    undo: () => {
      const { historyPast, historyFuture, currentProject, tasks, dependencies } = get();
      if (historyPast.length === 0 || !currentProject) return false;
      const prev = historyPast[historyPast.length - 1];
      const currentEntry = cloneEntry(currentProject, tasks, dependencies);

      set({
        currentProject: prev.project,
        tasks: prev.tasks,
        dependencies: prev.dependencies,
        historyPast: historyPast.slice(0, -1),
        historyFuture: [currentEntry, ...historyFuture.slice(0, MAX_HISTORY - 1)],
      });
      schedulePersist(get, set);
      return true;
    },

    redo: () => {
      const { historyPast, historyFuture, currentProject, tasks, dependencies } = get();
      if (historyFuture.length === 0 || !currentProject) return false;
      const next = historyFuture[0];
      const currentEntry = cloneEntry(currentProject, tasks, dependencies);

      set({
        currentProject: next.project,
        tasks: next.tasks,
        dependencies: next.dependencies,
        historyPast: [...historyPast.slice(-(MAX_HISTORY - 1)), currentEntry],
        historyFuture: historyFuture.slice(1),
      });
      schedulePersist(get, set);
      return true;
    },
  };
});

void diffDaysISO;
