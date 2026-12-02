export type ISODate = string; // "YYYY-MM-DD"

export type TaskType = 'task' | 'summary' | 'milestone';

export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';

export type ZoomLevel = 'day' | 'week' | 'month' | 'quarter';

export type Density = 'comfortable' | 'compact';

export interface Member {
  id: string;
  name: string;
  color: string;
}

export interface ProjectSettings {
  workdays: number[]; // 0=Sun .. 6=Sat, default [1,2,3,4,5]
  skipHolidays: boolean;
  autoSchedule: boolean;
  defaultTaskColor: string;
  showWeekends: boolean;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  settings: ProjectSettings;
  members: Member[];
  createdAt: number;
  updatedAt: number;
}

export interface Task {
  id: string;
  projectId: string;
  parentId: string | null;
  order: number;
  type: TaskType;
  title: string;
  startDate: ISODate;
  endDate: ISODate; // inclusive; for milestone, startDate === endDate
  progress: number; // 0..100
  assigneeIds: string[];
  color?: string;
  notes: string;
  collapsed: boolean;
  baselineStartDate?: ISODate;
  baselineEndDate?: ISODate;
}

export interface Dependency {
  id: string;
  projectId: string;
  fromTaskId: string;
  toTaskId: string;
  type: DependencyType;
  lagDays: number;
}

export interface ProjectSnapshot {
  project: Project;
  tasks: Task[];
  dependencies: Dependency[];
}

export interface CriticalInfo {
  es: number;
  ef: number;
  ls: number;
  lf: number;
  slackDays: number;
  isCritical: boolean;
}

export interface CriticalPathResult {
  taskInfo: Map<string, CriticalInfo>;
  criticalTaskIds: Set<string>;
  criticalDependencyIds: Set<string>;
  projectDurationDays: number;
}

export interface ComputedTaskRow {
  task: Task;
  wbsNumber: string;
  depth: number;
  hasChildren: boolean;
  effectiveType: TaskType;
  startDate: ISODate;
  endDate: ISODate;
  progress: number;
  durationDays: number; // calendar days (inclusive, 0 for milestone)
  workingDays: number; // working days excluding weekends/holidays
  isCritical: boolean;
  slackDays: number | null;
  isAncestorOnly: boolean; // true when shown only to preserve parent context in filter
}

export type StatusFilter = 'all' | 'not_started' | 'in_progress' | 'completed' | 'overdue';

export interface FilterState {
  search: string;
  assigneeId: string | 'all' | 'unassigned';
  status: StatusFilter;
  onlyCritical: boolean;
}

export type WbsColumnKey =
  | 'wbs'
  | 'title'
  | 'assignee'
  | 'startDate'
  | 'endDate'
  | 'duration'
  | 'progress';

export interface EditingCell {
  taskId: string;
  column: WbsColumnKey;
}

export interface FocusedCell {
  taskId: string;
  column: WbsColumnKey;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  canUndo?: boolean;
}

export const TASK_COLORS = [
  '#4f46e5', // Indigo
  '#2563eb', // Blue
  '#0891b2', // Cyan
  '#059669', // Emerald
  '#16a34a', // Green
  '#d97706', // Amber
  '#ea580c', // Orange
  '#dc2626', // Red
  '#db2777', // Pink
  '#7c3aed', // Violet
  '#475569', // Slate
] as const;

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  workdays: [1, 2, 3, 4, 5],
  skipHolidays: true,
  autoSchedule: true,
  defaultTaskColor: '#4f46e5',
  showWeekends: true,
};
