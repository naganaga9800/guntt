export type ISODate = string; // "YYYY-MM-DD"

export type TaskType = 'task' | 'summary' | 'milestone';

export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';

export type ZoomLevel = 'day' | 'week' | 'month' | 'quarter';

export type Density = 'comfortable' | 'compact';

export type ViewMode = 'gantt' | 'kanban' | 'summary' | 'calendar'; // Should Have 予約

export type ScheduleConstraintType = 'ASAP' | 'SNET' | 'FNLT' | 'MSO'; // Should Have 予約

export interface CalendarException {
  date: ISODate;
  kind: 'holiday' | 'workday'; // 特別休業日 / 特別稼働日
  label: string;
}

export interface ProjectCalendar {
  workdays: number[];
  skipJapaneseHolidays: boolean;
  exceptions: CalendarException[];
}

export interface MemberLeave {
  id: string;
  startDate: ISODate;
  endDate: ISODate;
  label?: string;
}

export interface Member {
  id: string;
  name: string;
  color: string;
  leaves?: MemberLeave[];
  dailyCapacityHours?: number; // Should Have 予約
  role?: string; // Should Have 予約
}

export type CustomFieldType =
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'date'
  | 'checkbox';

export interface CustomFieldOption {
  id: string;
  label: string;
  color: string;
}

export interface CustomFieldDefinition {
  id: string;
  name: string;
  type: CustomFieldType;
  options?: CustomFieldOption[];
  unit?: string;
  visibleInTable: boolean;
  columnWidth?: number;
  order: number;
}

export type CustomFieldValue = string | number | boolean | string[] | null;

export type FilterOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'in'
  | 'gte'
  | 'lte'
  | 'is_empty'
  | 'is_not_empty';

export interface CustomFilterRule {
  id: string;
  fieldId: string;
  operator: FilterOperator;
  value: CustomFieldValue;
}

export type GroupByOption =
  | { kind: 'wbs' }
  | { kind: 'assignee' }
  | { kind: 'status' }
  | { kind: 'customField'; fieldId: string };

export type ColorByOption =
  | { kind: 'task' }
  | { kind: 'assignee' }
  | { kind: 'variance' }
  | { kind: 'customField'; fieldId: string };

export interface SavedView {
  id: string;
  name: string;
  viewMode: ViewMode;
  groupBy: GroupByOption;
  colorBy: ColorByOption;
  customFilters: CustomFilterRule[];
  showProgressLine: boolean;
  showBaseline: boolean;
}

export interface ProjectSettings {
  workdays: number[]; // 0=Sun .. 6=Sat, default [1,2,3,4,5]
  skipHolidays: boolean;
  autoSchedule: boolean;
  respectMemberLeaves?: boolean;
  defaultTaskColor: string;
  showWeekends: boolean;
  baselineCapturedAt?: number;
  baselineLabel?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  settings: ProjectSettings;
  calendar?: ProjectCalendar;
  members: Member[];
  customFieldDefs?: CustomFieldDefinition[];
  savedViews?: SavedView[];
  createdAt: number;
  updatedAt: number;
}

export interface TaskAllocation {
  memberId: string;
  plannedHours?: number;
  allocationPercent?: number;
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
  // 予実管理
  baselineStartDate?: ISODate;
  baselineEndDate?: ISODate;
  actualStartDate?: ISODate;
  actualEndDate?: ISODate;
  // カスタムスキーマ & 制御
  customFields?: Record<string, CustomFieldValue>;
  pinned?: boolean;
  // Should Have 予約フィールド
  constraintType?: ScheduleConstraintType;
  constraintDate?: ISODate;
  estimatedHours?: number;
  actualHours?: number;
  allocations?: TaskAllocation[];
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
  slackDays: number; // Total Float 互換エイリアス
  totalFloatDays: number;
  freeFloatDays: number;
  isCritical: boolean;
  constraintViolated?: boolean;
  constraintMessage?: string;
}

export interface CriticalPathResult {
  taskInfo: Map<string, CriticalInfo>;
  criticalTaskIds: Set<string>;
  criticalDependencyIds: Set<string>;
  projectDurationDays: number;
}

export type ScheduleHealth = 'completed' | 'ahead' | 'on_track' | 'delayed' | 'overdue';

export interface ComputedTaskRow {
  rowKind?: 'task';
  task: Task;
  wbsNumber: string;
  depth: number;
  hasChildren: boolean;
  effectiveType: TaskType;
  startDate: ISODate;
  endDate: ISODate;
  progress: number;
  durationDays: number; // calendar days (inclusive, 0 for milestone)
  workingDays: number; // working days excluding weekends/holidays/leaves
  isCritical: boolean;
  slackDays: number | null;
  totalFloatDays: number | null;
  freeFloatDays: number | null;
  constraintViolated: boolean;
  constraintMessage?: string;
  isAncestorOnly: boolean;
  // 予実差異
  startVarianceDays: number | null;
  endVarianceDays: number | null;
  scheduleHealth: ScheduleHealth;
  // 動的色分け解決済みカラー
  resolvedColor: string;
}

export interface GroupHeaderRow {
  rowKind: 'group';
  groupKey: string;
  label: string;
  color?: string;
  taskCount: number;
  startDate: ISODate | null;
  endDate: ISODate | null;
  progress: number;
}

export type DisplayRow = ComputedTaskRow | GroupHeaderRow;

export type StatusFilter = 'all' | 'not_started' | 'in_progress' | 'completed' | 'overdue';

export interface FilterState {
  search: string;
  assigneeId: string | 'all' | 'unassigned';
  status: StatusFilter;
  onlyCritical: boolean;
  customFilters: CustomFilterRule[];
}

export type FixedWbsColumnKey =
  | 'wbs'
  | 'title'
  | 'assignee'
  | 'startDate'
  | 'endDate'
  | 'duration'
  | 'progress'
  | 'variance'
  | 'actualStartDate'
  | 'actualEndDate'
  | 'float'
  | 'estimatedHours';

export type WbsColumnKey = FixedWbsColumnKey | `cf:${string}`;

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
  respectMemberLeaves: true,
  defaultTaskColor: '#4f46e5',
  showWeekends: true,
};

export const DEFAULT_PROJECT_CALENDAR: ProjectCalendar = {
  workdays: [1, 2, 3, 4, 5],
  skipJapaneseHolidays: true,
  exceptions: [],
};
