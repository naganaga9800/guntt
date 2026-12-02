import { create } from 'zustand';
import type {
  Density,
  EditingCell,
  FilterState,
  FocusedCell,
  ToastItem,
  ZoomLevel,
} from '../domain/types';

export type ActiveModal = 'none' | 'settings' | 'io' | 'shortcuts' | 'newProject';
export type MobileViewMode = 'split' | 'list' | 'timeline';

interface UiPrefs {
  darkMode: boolean;
  density: Density;
  tableWidth: number;
  zoomLevel: ZoomLevel;
  showCriticalPath: boolean;
  showDependencies: boolean;
  showTodayLine: boolean;
  showBaseline: boolean;
}

const PREFS_KEY = 'guntt_ui_prefs_v1';

function loadPrefs(): Partial<UiPrefs> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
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

function applyDarkClass(dark: boolean): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', dark);
  }
}

const initialPrefs = loadPrefs();
const initialDark =
  typeof initialPrefs.darkMode === 'boolean'
    ? initialPrefs.darkMode
    : typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches;

applyDarkClass(initialDark);

export const DEFAULT_FILTER: FilterState = {
  search: '',
  assigneeId: 'all',
  status: 'all',
  onlyCritical: false,
};

interface UiState {
  zoomLevel: ZoomLevel;
  density: Density;
  darkMode: boolean;
  tableWidth: number;
  mobileView: MobileViewMode;
  showCriticalPath: boolean;
  showDependencies: boolean;
  showTodayLine: boolean;
  showBaseline: boolean;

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
  setDensity: (density: Density) => void;
  toggleDarkMode: () => void;
  setTableWidth: (width: number) => void;
  setMobileView: (view: MobileViewMode) => void;
  toggleCriticalPath: () => void;
  toggleDependencies: () => void;
  toggleTodayLine: () => void;
  toggleBaseline: () => void;

  setFilter: (patch: Partial<FilterState>) => void;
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
    darkMode: state.darkMode,
    density: state.density,
    tableWidth: state.tableWidth,
    zoomLevel: state.zoomLevel,
    showCriticalPath: state.showCriticalPath,
    showDependencies: state.showDependencies,
    showTodayLine: state.showTodayLine,
    showBaseline: state.showBaseline,
  });
}

export const useUiStore = create<UiState>((set, get) => ({
  zoomLevel: initialPrefs.zoomLevel ?? 'day',
  density: initialPrefs.density ?? 'comfortable',
  darkMode: initialDark,
  tableWidth: initialPrefs.tableWidth ?? 540,
  mobileView: 'split',
  showCriticalPath: initialPrefs.showCriticalPath ?? false,
  showDependencies: initialPrefs.showDependencies ?? true,
  showTodayLine: initialPrefs.showTodayLine ?? true,
  showBaseline: initialPrefs.showBaseline ?? false,

  filter: { ...DEFAULT_FILTER },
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

  setDensity: (density) => {
    set({ density });
    persistCurrentPrefs(get());
  },

  toggleDarkMode: () => {
    const next = !get().darkMode;
    applyDarkClass(next);
    set({ darkMode: next });
    persistCurrentPrefs(get());
  },

  setTableWidth: (width) => {
    const clamped = Math.max(240, Math.min(920, Math.round(width)));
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

  setFilter: (patch) =>
    set((s) => ({
      filter: { ...s.filter, ...patch },
    })),

  resetFilter: () => set({ filter: { ...DEFAULT_FILTER } }),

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
