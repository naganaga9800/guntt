import { useEffect } from 'react';
import type { ComputedTaskRow, WbsColumnKey } from '../domain/types';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

const NAV_COLUMNS: WbsColumnKey[] = ['title', 'assignee', 'startDate', 'endDate', 'progress'];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useKeyboardNavigation(rows: ComputedTaskRow[]) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();
      const proj = useProjectStore.getState();

      // Esc はモーダルやインスペクタを閉じるために常に反応
      if (e.key === 'Escape') {
        if (ui.editingCell) {
          ui.setEditingCell(null);
          return;
        }
        if (ui.activeModal !== 'none') {
          ui.setActiveModal('none');
          return;
        }
        if (ui.selectedDependencyId) {
          ui.selectDependency(null);
          return;
        }
        if (ui.inspectorTaskId) {
          ui.openInspector(null);
          return;
        }
        ui.clearSelection();
        return;
      }

      // モーダルが開いている間や入力フィールド編集中はグローバルショートカットを抑制
      if (ui.activeModal !== 'none') return;
      if (isEditableElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;

      // Undo / Redo
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (proj.redo()) ui.pushToast('やり直しました', 'info');
        } else {
          if (proj.undo()) ui.pushToast('元に戻しました', 'info');
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (proj.redo()) ui.pushToast('やり直しました', 'info');
        return;
      }

      // Help modal (?)
      if (e.key === '?' && !mod) {
        e.preventDefault();
        ui.setActiveModal('shortcuts');
        return;
      }

      // Jump to Today (T)
      if (e.key.toLowerCase() === 't' && !mod && !e.altKey) {
        e.preventDefault();
        ui.requestScrollToToday();
        return;
      }

      // Ctrl + Enter: insert new task below current selection
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        const refId =
          ui.focusedCell?.taskId ??
          (ui.selectedTaskIds.length > 0
            ? ui.selectedTaskIds[ui.selectedTaskIds.length - 1]
            : null);
        const created = proj.addTask({ afterTaskId: refId });
        if (created) {
          ui.setSelectedTaskIds([created.id]);
          ui.setFocusedCell({ taskId: created.id, column: 'title' });
          ui.setEditingCell({ taskId: created.id, column: 'title' });
        }
        return;
      }

      // Ctrl + D: duplicate selected tasks
      if (mod && e.key.toLowerCase() === 'd') {
        if (ui.selectedTaskIds.length > 0) {
          e.preventDefault();
          const ids = proj.duplicateTasks(ui.selectedTaskIds);
          ui.setSelectedTaskIds(ids);
          ui.pushToast(`${ids.length}件を複製しました`, 'success', true);
        }
        return;
      }

      // Delete: delete selected tasks or selected dependency
      if (e.key === 'Delete') {
        if (ui.selectedDependencyId) {
          e.preventDefault();
          proj.deleteDependency(ui.selectedDependencyId);
          ui.selectDependency(null);
          ui.pushToast('依存関係を削除しました', 'info', true);
          return;
        }
        if (ui.selectedTaskIds.length > 0) {
          e.preventDefault();
          const count = proj.deleteTasks(ui.selectedTaskIds);
          ui.clearSelection();
          if (count > 0) {
            ui.pushToast(`${count}件のタスクを削除しました`, 'info', true);
          }
        }
        return;
      }

      if (rows.length === 0) return;

      const curTaskId =
        ui.focusedCell?.taskId ?? ui.selectedTaskIds[0] ?? rows[0].task.id;
      const curRowIdx = Math.max(
        0,
        rows.findIndex((r) => r.task.id === curTaskId)
      );
      const curCol: WbsColumnKey = ui.focusedCell?.column ?? 'title';
      const curColIdx = Math.max(0, NAV_COLUMNS.indexOf(curCol));
      const curRow = rows[curRowIdx];

      // Alt + ArrowRight / ArrowLeft: Indent / Outdent
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        if (proj.indentTask(curRow.task.id)) {
          ui.pushToast('タスクを子階層へインデントしました', 'info', true);
        }
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        if (proj.outdentTask(curRow.task.id)) {
          ui.pushToast('タスクの階層を上げました', 'info', true);
        }
        return;
      }

      // Space: toggle collapse for summary task
      if (e.key === ' ' && curRow.hasChildren) {
        e.preventDefault();
        proj.toggleCollapse(curRow.task.id);
        return;
      }

      // Arrow Navigation
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextRow = rows[Math.min(rows.length - 1, curRowIdx + 1)];
        ui.setFocusedCell({ taskId: nextRow.task.id, column: curCol });
        ui.selectTask(nextRow.task.id, e.shiftKey ? 'range' : 'replace', rows.map((r) => r.task.id));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevRow = rows[Math.max(0, curRowIdx - 1)];
        ui.setFocusedCell({ taskId: prevRow.task.id, column: curCol });
        ui.selectTask(prevRow.task.id, e.shiftKey ? 'range' : 'replace', rows.map((r) => r.task.id));
        return;
      }
      if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault();
        const nextCol = NAV_COLUMNS[Math.min(NAV_COLUMNS.length - 1, curColIdx + 1)];
        ui.setFocusedCell({ taskId: curRow.task.id, column: nextCol });
        return;
      }
      if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
        e.preventDefault();
        const prevCol = NAV_COLUMNS[Math.max(0, curColIdx - 1)];
        ui.setFocusedCell({ taskId: curRow.task.id, column: prevCol });
        return;
      }

      // Enter / F2: start inline edit on focused cell
      if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault();
        const isSummary = curRow.effectiveType === 'summary';
        const isMilestone = curRow.effectiveType === 'milestone';
        if (curCol === 'title') {
          ui.setEditingCell({ taskId: curRow.task.id, column: 'title' });
        } else if (!isSummary && curCol === 'startDate') {
          ui.setEditingCell({ taskId: curRow.task.id, column: 'startDate' });
        } else if (!isSummary && !isMilestone && curCol === 'endDate') {
          ui.setEditingCell({ taskId: curRow.task.id, column: 'endDate' });
        } else if (!isSummary && curCol === 'progress') {
          ui.setEditingCell({ taskId: curRow.task.id, column: 'progress' });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rows]);
}
