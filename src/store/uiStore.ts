import { create } from 'zustand';
import type {
  ColorByOption,
  CustomFilterRule,
  Density,
  EditingCell,
  FilterState,
  FixedWbsColumnKey,
  FocusedCell,
  GroupByOption,
  ISODate,
  SavedView,
  ToastItem,
  ViewMode,
  ZoomLevel,
} from '../domain/types';

export type ActiveModal = 'none' | 'settings' | 'io' | 'shortcuts' | 'newProject';
export type MobileViewMode = 'split' | 'list' | 'timeline';

interface UiPrefs {
  density: Density;
  tableWidth: number;
  zoomLevel: ZoomLevel;
  viewMode: ViewMode;
  showCriticalPath: boolean;
  showDependencies: boolean;
  showTodayLine: boolean;
  showBaseline: boolean;
  showProgressLine: boolean;
  showWorkload: boolean;
  hiddenColumns: FixedWbsColumnKey[];
  columnWidths: Record<string, number>;
}

const PREFS_KEY = 'guntt_ui_prefs_v2';

function loadPrefs(): Partial<UiPrefs> {
  try {
    const raw = localStorage.getItem(PREFS_KEY) ?? localStorage.getItem('guntt_ui_prefs_v1');
    return raw ? (JSON.parse(raw) as Partial<UiPrefs>) : {};
  } catch {
    return {};
  }
}

function savePrefs(prefs: UiPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

const initialPrefs = loadPrefs();

export const DEFAULT_FILTER: FilterState = {
  search: '',
  assigneeId: 'all',
  status: 'all',
  onlyCritical: false,
  customFilters: [],
};

// 既定では予実差は表示、実績開始/終了日・余裕日(TF/FF)・見積工数はオプション列として非表示スタート
const DEFAULT_HIDDEN_COLUMNS: FixedWbsColumnKey[] = [
  'actualStartDate',
  'actualEndDate',
  'float',
  'estimatedHours',
];

interface UiState {
  zoomLevel: ZoomLevel;
  viewMode: ViewMode;
  density: Density;
  tableWidth: number;
  mobileView: MobileViewMode;
  showCriticalPath: boolean;
  showDependencies: boolean;
  showTodayLine: boolean;
  showBaseline: boolean;
  showProgressLine: boolean;
  showWorkload: boolean;
  progressLineDate: ISODate | null; // null は「今日」
  groupBy: GroupByOption;
  colorBy: ColorByOption;
  hiddenColumns: FixedWbsColumnKey[];
  columnWidths: Record<string, number>;

  filter: FilterState;
  selectedTaskIds: string[];
  focusedCell: FocusedCell | null;
  editingCell: EditingCell | null;
  inspectorTaskId: string | null;
  selectedDependencyId: string | null;
  activeModal: ActiveModal;
  toasts: ToastItem[];
  scrollToTodayNonce: number;

  setZoomLevel: (zoom: ZoomLevel) => void;
  stepZoom: (direction: 'in' | 'out') => void;
  setViewMode: (mode: ViewMode) => void;
  setDensity: (density: Density) => void;
  setTableWidth: (width: number) => void;
  setMobileView: (view: MobileViewMode) => void;
  toggleCriticalPath: () => void;
  toggleDependencies: () => void;
  toggleTodayLine: () => void;
  toggleBaseline: () => void;
  toggleProgressLine: () => void;
  toggleWorkload: () => void;
  setProgressLineDate: (date: ISODate | null) => void;
  setGroupBy: (groupBy: GroupByOption) => void;
  setColorBy: (colorBy: ColorByOption) => void;
  toggleColumnVisibility: (col: FixedWbsColumnKey) => void;
  setColumnWidth: (colKey: string, width: number) => void;
  applySavedView: (view: SavedView) => void;

  setFilter: (patch: Partial<FilterState>) => void;
  addCustomFilterRule: (rule: CustomFilterRule) => void;
  updateCustomFilterRule: (ruleId: string, patch: Partial<CustomFilterRule>) => void;
  removeCustomFilterRule: (ruleId: string) => void;
  resetFilter: () => void;

  selectTask: (taskId: string, mode?: 'replace' | 'toggle' | 'range', orderedIds?: string[]) => void;
  setSelectedTaskIds: (ids: string[]) => void;
  clearSelection: () => void;
  setFocusedCell: (cell: FocusedCell | null) => void;
  setEditingCell: (cell: EditingCell | null) => void;
  openInspector: (taskId: string | null) => void;
  selectDependency: (depId: string | null) => void;
  setActiveModal: (modal: ActiveModal) => void;

  pushToast: (message: string, type?: ToastItem['type'], canUndo?: boolean) => void;
  dismissToast: (id: string) => void;
  requestScrollToToday: () => void;
}

const ZOOM_ORDER: ZoomLevel[] = ['day', 'week', 'month', 'quarter'];

function persistCurrentPrefs(state: UiState) {
  savePrefs({
    density: state.density,
    tableWidth: state.tableWidth,
    zoomLevel: state.zoomLevel,
    viewMode: state.viewMode,
    showCriticalPath: state.showCriticalPath,
    showDependencies: state.showDependencies,
    showTodayLine: state.showTodayLine,
    showBaseline: state.showBaseline,
    showProgressLine: state.showProgressLine,
    showWorkload: state.showWorkload,
    hiddenColumns: state.hiddenColumns,
    columnWidths: state.columnWidths,
  });
}

export const useUiStore = create<UiState>((set, get) => ({
  zoomLevel: initialPrefs.zoomLevel ?? 'day',
  viewMode: initialPrefs.viewMode ?? 'gantt',
  density: initialPrefs.density ?? 'comfortable',
  tableWidth: initialPrefs.tableWidth ?? 580,
  mobileView: 'split',
  showCriticalPath: initialPrefs.showCriticalPath ?? false,
  showDependencies: initialPrefs.showDependencies ?? true,
  showTodayLine: initialPrefs.showTodayLine ?? true,
  showBaseline: initialPrefs.showBaseline ?? true,
  showProgressLine: initialPrefs.showProgressLine ?? false,
  showWorkload: initialPrefs.showWorkload ?? false,
  progressLineDate: null,
  groupBy: { kind: 'wbs' },
  colorBy: { kind: 'task' },
  hiddenColumns: initialPrefs.hiddenColumns ?? DEFAULT_HIDDEN_COLUMNS,
  columnWidths: initialPrefs.columnWidths ?? {},

  filter: { ...DEFAULT_FILTER, customFilters: [] },
  selectedTaskIds: [],
  focusedCell: null,
  editingCell: null,
  inspectorTaskId: null,
  selectedDependencyId: null,
  activeModal: 'none',
  toasts: [],
  scrollToTodayNonce: 0,

  setZoomLevel: (zoomLevel) => {
    set({ zoomLevel });
    persistCurrentPrefs(get());
  },

  stepZoom: (direction) => {
    const cur = get().zoomLevel;
    const idx = ZOOM_ORDER.indexOf(cur);
    const nextIdx =
      direction === 'in'
        ? Math.max(0, idx - 1)
        : Math.min(ZOOM_ORDER.length - 1, idx + 1);
    if (nextIdx !== idx) {
      set({ zoomLevel: ZOOM_ORDER[nextIdx] });
      persistCurrentPrefs(get());
    }
  },

  setViewMode: (viewMode) => {
    set({ viewMode });
    persistCurrentPrefs(get());
  },

  setDensity: (density) => {
    set({ density });
    persistCurrentPrefs(get());
  },

  setTableWidth: (width) => {
    const clamped = Math.max(240, Math.min(980, Math.round(width)));
    set({ tableWidth: clamped });
    persistCurrentPrefs(get());
  },

  setMobileView: (mobileView) => set({ mobileView }),

  toggleCriticalPath: () => {
    set((s) => ({ showCriticalPath: !s.showCriticalPath }));
    persistCurrentPrefs(get());
  },

  toggleDependencies: () => {
    set((s) => ({ showDependencies: !s.showDependencies }));
    persistCurrentPrefs(get());
  },

  toggleTodayLine: () => {
    set((s) => ({ showTodayLine: !s.showTodayLine }));
    persistCurrentPrefs(get());
  },

  toggleBaseline: () => {
    set((s) => ({ showBaseline: !s.showBaseline }));
    persistCurrentPrefs(get());
  },

  toggleProgressLine: () => {
    set((s) => ({ showProgressLine: !s.showProgressLine }));
    persistCurrentPrefs(get());
  },

  toggleWorkload: () => {
    set((s) => ({ showWorkload: !s.showWorkload }));
    persistCurrentPrefs(get());
  },

  setProgressLineDate: (progressLineDate) => set({ progressLineDate }),

  setGroupBy: (groupBy) => set({ groupBy }),

  setColorBy: (colorBy) => set({ colorBy }),

  toggleColumnVisibility: (col) => {
    set((s) => {
      const exists = s.hiddenColumns.includes(col);
      return {
        hiddenColumns: exists
          ? s.hiddenColumns.filter((c) => c !== col)
          : [...s.hiddenColumns, col],
      };
    });
    persistCurrentPrefs(get());
  },

  setColumnWidth: (colKey, width) => {
    const clamped = Math.max(48, Math.min(420, Math.round(width)));
    set((s) => ({
      columnWidths: { ...s.columnWidths, [colKey]: clamped },
    }));
    persistCurrentPrefs(get());
  },

  applySavedView: (view) => {
    set((s) => ({
      viewMode: view.viewMode ?? s.viewMode,
      groupBy: view.groupBy,
      colorBy: view.colorBy,
      showProgressLine: view.showProgressLine,
      showBaseline: view.showBaseline,
      filter: {
        ...s.filter,
        customFilters: view.customFilters.map((r) => ({ ...r })),
      },
    }));
    persistCurrentPrefs(get());
  },

  setFilter: (patch) =>
    set((s) => ({
      filter: { ...s.filter, ...patch },
    })),

  addCustomFilterRule: (rule) =>
    set((s) => ({
      filter: {
        ...s.filter,
        customFilters: [...s.filter.customFilters, rule],
      },
    })),

  updateCustomFilterRule: (ruleId, patch) =>
    set((s) => ({
      filter: {
        ...s.filter,
        customFilters: s.filter.customFilters.map((r) =>
          r.id === ruleId ? { ...r, ...patch } : r
        ),
      },
    })),

  removeCustomFilterRule: (ruleId) =>
    set((s) => ({
      filter: {
        ...s.filter,
        customFilters: s.filter.customFilters.filter((r) => r.id !== ruleId),
      },
    })),

  resetFilter: () => set({ filter: { ...DEFAULT_FILTER, customFilters: [] } }),

  selectTask: (taskId, mode = 'replace', orderedIds) => {
    const cur = get().selectedTaskIds;
    if (mode === 'replace') {
      set({ selectedTaskIds: [taskId], selectedDependencyId: null });
    } else if (mode === 'toggle') {
      const exists = cur.includes(taskId);
      set({
        selectedTaskIds: exists ? cur.filter((id) => id !== taskId) : [...cur, taskId],
        selectedDependencyId: null,
      });
    } else if (mode === 'range' && orderedIds && cur.length > 0) {
      const anchor = cur[cur.length - 1];
      const aIdx = orderedIds.indexOf(anchor);
      const bIdx = orderedIds.indexOf(taskId);
      if (aIdx >= 0 && bIdx >= 0) {
        const [start, end] = aIdx < bIdx ? [aIdx, bIdx] : [bIdx, aIdx];
        const rangeIds = orderedIds.slice(start, end + 1);
        const merged = Array.from(new Set([...cur, ...rangeIds]));
        set({ selectedTaskIds: merged, selectedDependencyId: null });
      } else {
        set({ selectedTaskIds: [taskId], selectedDependencyId: null });
      }
    }
  },

  setSelectedTaskIds: (ids) => set({ selectedTaskIds: ids }),

  clearSelection: () =>
    set({ selectedTaskIds: [], editingCell: null, selectedDependencyId: null }),

  setFocusedCell: (focusedCell) => set({ focusedCell }),

  setEditingCell: (editingCell) => set({ editingCell }),

  openInspector: (inspectorTaskId) =>
    set({ inspectorTaskId, selectedDependencyId: null }),

  selectDependency: (selectedDependencyId) => set({ selectedDependencyId }),

  setActiveModal: (activeModal) => set({ activeModal }),

  pushToast: (message, type = 'info', canUndo = false) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-3), { id, message, type, canUndo }],
    }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  requestScrollToToday: () =>
    set((s) => ({ scrollToTodayNonce: s.scrollToTodayNonce + 1 })),
}));
