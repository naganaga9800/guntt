import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Diamond,
  Flame,
  GripVertical,
  PanelRightOpen,
  Plus,
  UserPlus,
} from 'lucide-react';
import type { ComputedTaskRow, Member, WbsColumnKey } from '../../domain/types';
import { formatShortDate } from '../../domain/dateUtils';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

interface WbsTableProps {
  rows: ComputedTaskRow[];
  rowHeight: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  scrollTop: number;
  viewportHeight: number;
  compactMobileSplit?: boolean;
}

type DropPosition = 'before' | 'inside' | 'after';

export const WbsTable: React.FC<WbsTableProps> = ({
  rows,
  rowHeight,
  scrollContainerRef,
  onScroll,
  scrollTop,
  viewportHeight,
  compactMobileSplit = false,
}) => {
  const currentProject = useProjectStore((s) => s.currentProject);
  const addTask = useProjectStore((s) => s.addTask);
  const updateTask = useProjectStore((s) => s.updateTask);
  const toggleCollapse = useProjectStore((s) => s.toggleCollapse);
  const setAllCollapsed = useProjectStore((s) => s.setAllCollapsed);
  const moveTask = useProjectStore((s) => s.moveTask);
  const addMember = useProjectStore((s) => s.addMember);

  const selectedTaskIds = useUiStore((s) => s.selectedTaskIds);
  const selectTask = useUiStore((s) => s.selectTask);
  const focusedCell = useUiStore((s) => s.focusedCell);
  const setFocusedCell = useUiStore((s) => s.setFocusedCell);
  const editingCell = useUiStore((s) => s.editingCell);
  const setEditingCell = useUiStore((s) => s.setEditingCell);
  const openInspector = useUiStore((s) => s.openInspector);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const pushToast = useUiStore((s) => s.pushToast);

  const [quickTitle, setQuickTitle] = useState('');
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    taskId: string;
    position: DropPosition;
  } | null>(null);
  const [assigneePopoverTaskId, setAssigneePopoverTaskId] = useState<string | null>(null);
  const [newMemberName, setNewMemberName] = useState('');

  const members = currentProject?.members ?? [];
  const memberMap = new Map<string, Member>(members.map((m) => [m.id, m]));
  const orderedIds = rows.map((r) => r.task.id);

  const anyExpanded = rows.some((r) => r.hasChildren && !r.task.collapsed);

  // 仮想スクロール範囲
  const overscan = 8;
  const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil((viewportHeight || 700) / rowHeight) + overscan * 2;
  const endIdx = Math.min(rows.length, startIdx + visibleCount);
  const visibleSlice = rows.slice(startIdx, endIdx);
  const topSpacer = startIdx * rowHeight;
  const bottomSpacer = Math.max(0, (rows.length - endIdx) * rowHeight);

  const handleRowClick = (e: React.MouseEvent, taskId: string, column: WbsColumnKey) => {
    setFocusedCell({ taskId, column });
    if (e.shiftKey) {
      selectTask(taskId, 'range', orderedIds);
    } else if (e.ctrlKey || e.metaKey) {
      selectTask(taskId, 'toggle', orderedIds);
    } else {
      selectTask(taskId, 'replace', orderedIds);
    }
  };

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    const lastId = rows.length > 0 ? rows[rows.length - 1].task.id : null;
    const created = addTask({ afterTaskId: lastId, parentId: null, title });
    if (created) {
      setQuickTitle('');
      selectTask(created.id, 'replace');
      setFocusedCell({ taskId: created.id, column: 'title' });
    }
  };

  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    setDragTaskId(taskId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDragOverRow = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!dragTaskId || dragTaskId === targetId) {
      setDropIndicator(null);
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    let position: DropPosition = 'inside';
    if (ratio < 0.28) position = 'before';
    else if (ratio > 0.72) position = 'after';
    setDropIndicator({ taskId: targetId, position });
  };

  const handleDropRow = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = dragTaskId || e.dataTransfer.getData('text/plain');
    if (sourceId && dropIndicator && sourceId !== targetId) {
      const ok = moveTask(sourceId, targetId, dropIndicator.position);
      if (!ok) {
        pushToast('子孫タスクの中へは移動できません', 'warning');
      }
    }
    setDragTaskId(null);
    setDropIndicator(null);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-950 select-none">
      {/* Sticky Column Header (height = 52px to match Timeline 2-tier header) */}
      <div className="h-[52px] shrink-0 flex items-center border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        {!compactMobileSplit && (
          <div className="w-6 shrink-0 flex items-center justify-center">
            <button
              type="button"
              onClick={() => setAllCollapsed(anyExpanded)}
              title={anyExpanded ? 'すべて折りたたむ' : 'すべて展開'}
              className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              {anyExpanded ? (
                <ChevronsDownUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronsUpDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}
        {!compactMobileSplit && <div className="w-11 shrink-0 px-1 text-center">WBS</div>}
        <div className="flex-1 min-w-0 px-2 truncate">タスク名</div>
        {!compactMobileSplit && <div className="w-20 shrink-0 px-1.5 hidden sm:block">担当</div>}
        {!compactMobileSplit && <div className="w-[74px] shrink-0 px-1 text-center hidden md:block">開始</div>}
        {!compactMobileSplit && <div className="w-[74px] shrink-0 px-1 text-center hidden md:block">終了</div>}
        {!compactMobileSplit && <div className="w-12 shrink-0 px-1 text-right hidden lg:block">営業日</div>}
        {!compactMobileSplit && <div className="w-16 shrink-0 px-2 text-right">進捗</div>}
      </div>

      {/* Scrollable Body */}
      <div
        ref={scrollContainerRef}
        onScroll={onScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden relative"
      >
        <div style={{ height: topSpacer }} />

        {visibleSlice.map((row) => {
          const { task } = row;
          const isSelected = selectedTaskIds.includes(task.id);
          const isSummary = row.effectiveType === 'summary';
          const isMilestone = row.effectiveType === 'milestone';
          const isDropTarget = dropIndicator?.taskId === task.id;
          const dropPos = isDropTarget ? dropIndicator?.position : null;

          const isCellFocused = (col: WbsColumnKey) =>
            focusedCell?.taskId === task.id && focusedCell?.column === col;
          const isCellEditing = (col: WbsColumnKey) =>
            editingCell?.taskId === task.id && editingCell?.column === col;

          return (
            <div
              key={task.id}
              draggable={!compactMobileSplit}
              onDragStart={(e) => handleDragStart(e, task.id)}
              onDragOver={(e) => handleDragOverRow(e, task.id)}
              onDragLeave={() => {
                if (dropIndicator?.taskId === task.id) setDropIndicator(null);
              }}
              onDrop={(e) => handleDropRow(e, task.id)}
              onDragEnd={() => {
                setDragTaskId(null);
                setDropIndicator(null);
              }}
              style={{ height: rowHeight }}
              className={`group relative flex items-center border-b border-slate-100 dark:border-slate-800/80 text-xs transition-colors ${
                isSelected
                  ? 'bg-indigo-50/80 dark:bg-indigo-500/15'
                  : 'hover:bg-slate-50/90 dark:hover:bg-slate-900/70'
              } ${row.isAncestorOnly ? 'opacity-55' : ''} ${
                dropPos === 'inside' ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/20' : ''
              }`}
            >
              {/* Drop indicator lines */}
              {dropPos === 'before' && (
                <div className="absolute left-0 right-0 top-0 h-0.5 bg-indigo-500 z-20 pointer-events-none" />
              )}
              {dropPos === 'after' && (
                <div className="absolute left-0 right-0 bottom-0 h-0.5 bg-indigo-500 z-20 pointer-events-none" />
              )}

              {/* Drag Handle */}
              {!compactMobileSplit && (
                <div
                  className="w-6 shrink-0 h-full flex items-center justify-center text-slate-300 dark:text-slate-600 group-hover:text-slate-500 cursor-grab active:cursor-grabbing"
                  title="ドラッグして並び替え・階層移動"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </div>
              )}

              {/* WBS Number */}
              {!compactMobileSplit && (
                <div
                  onClick={(e) => handleRowClick(e, task.id, 'wbs')}
                  className="w-11 shrink-0 px-1 text-center font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate"
                >
                  {row.wbsNumber}
                </div>
              )}

              {/* Title Cell (hierarchical) */}
              <div
                onClick={(e) => handleRowClick(e, task.id, 'title')}
                onDoubleClick={() => setEditingCell({ taskId: task.id, column: 'title' })}
                className={`flex-1 min-w-0 h-full flex items-center gap-1 pr-1 overflow-hidden ${
                  isCellFocused('title')
                    ? 'ring-2 ring-inset ring-indigo-500/80 rounded-sm'
                    : ''
                }`}
                style={{
                  paddingLeft: `${(compactMobileSplit ? 4 : 6) + row.depth * (compactMobileSplit ? 10 : 16)}px`,
                }}
              >
                {/* Collapse Toggle */}
                {row.hasChildren ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapse(task.id);
                    }}
                    className="w-4 h-4 shrink-0 flex items-center justify-center rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                  >
                    {task.collapsed ? (
                      <ChevronRight className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                ) : (
                  <span className="w-4 shrink-0 flex items-center justify-center">
                    {isMilestone ? (
                      <Diamond className="w-3 h-3 text-amber-500 fill-amber-500/30" />
                    ) : (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            task.color || currentProject?.settings.defaultTaskColor || '#4f46e5',
                        }}
                      />
                    )}
                  </span>
                )}

                {isCellEditing('title') ? (
                  <InlineTextInput
                    initialValue={task.title}
                    onCommit={(val) => {
                      const trimmed = val.trim();
                      if (trimmed && trimmed !== task.title) {
                        updateTask(task.id, { title: trimmed });
                      }
                      setEditingCell(null);
                    }}
                    onCancel={() => setEditingCell(null)}
                  />
                ) : (
                  <span
                    className={`truncate flex-1 ${
                      isSummary
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                    title={task.title}
                  >
                    {task.title}
                  </span>
                )}

                {showCriticalPath && row.isCritical && (
                  <Flame
                    className="w-3 h-3 shrink-0 text-rose-500"
                    aria-label="クリティカルパス"
                  />
                )}

                {/* Hover / Selected Quick Actions */}
                <div
                  className={`${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  } flex items-center gap-0.5 shrink-0 transition-opacity`}
                >
                  {!compactMobileSplit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const child = addTask({ parentId: task.id });
                        if (child) {
                          selectTask(child.id, 'replace');
                          setFocusedCell({ taskId: child.id, column: 'title' });
                          setEditingCell({ taskId: child.id, column: 'title' });
                        }
                      }}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-indigo-600"
                      title="子タスクを追加"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openInspector(task.id);
                    }}
                    className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-indigo-600"
                    title="詳細パネルを開く"
                  >
                    <PanelRightOpen className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Assignee Cell */}
              {!compactMobileSplit && (
              <div
                onClick={(e) => {
                  handleRowClick(e, task.id, 'assignee');
                  setAssigneePopoverTaskId(
                    assigneePopoverTaskId === task.id ? null : task.id
                  );
                }}
                className={`relative w-20 shrink-0 h-full px-1.5 hidden sm:flex items-center cursor-pointer ${
                  isCellFocused('assignee')
                    ? 'ring-2 ring-inset ring-indigo-500/80 rounded-sm'
                    : ''
                }`}
              >
                {task.assigneeIds.length === 0 ? (
                  <span className="text-slate-300 dark:text-slate-600 text-[11px]">—</span>
                ) : (
                  <div className="flex items-center -space-x-1 overflow-hidden">
                    {task.assigneeIds.slice(0, 3).map((mId) => {
                      const m = memberMap.get(mId);
                      if (!m) return null;
                      return (
                        <span
                          key={m.id}
                          title={m.name}
                          className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold text-white ring-1 ring-white dark:ring-slate-900 shrink-0"
                          style={{ backgroundColor: m.color }}
                        >
                          {m.name.slice(0, 1)}
                        </span>
                      );
                    })}
                    {task.assigneeIds.length === 1 && (
                      <span className="pl-2 truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {memberMap.get(task.assigneeIds[0])?.name.split(' ')[0]}
                      </span>
                    )}
                  </div>
                )}

                {assigneePopoverTaskId === task.id && (
                  <AssigneePopover
                    members={members}
                    selectedIds={task.assigneeIds}
                    newMemberName={newMemberName}
                    setNewMemberName={setNewMemberName}
                    onToggle={(mId) => {
                      const exists = task.assigneeIds.includes(mId);
                      const next = exists
                        ? task.assigneeIds.filter((id) => id !== mId)
                        : [...task.assigneeIds, mId];
                      updateTask(task.id, { assigneeIds: next });
                    }}
                    onCreateMember={() => {
                      const created = addMember(newMemberName);
                      if (created) {
                        updateTask(task.id, {
                          assigneeIds: [...task.assigneeIds, created.id],
                        });
                        setNewMemberName('');
                      }
                    }}
                    onClose={() => setAssigneePopoverTaskId(null)}
                  />
                )}
              </div>
              )}

              {/* Start Date Cell */}
              {!compactMobileSplit && (
              <div
                onClick={(e) => {
                  handleRowClick(e, task.id, 'startDate');
                  if (!isSummary) setEditingCell({ taskId: task.id, column: 'startDate' });
                }}
                className={`w-[74px] shrink-0 h-full px-1 hidden md:flex items-center justify-center font-mono text-[11px] ${
                  isSummary
                    ? 'text-slate-400 dark:text-slate-500 italic'
                    : 'text-slate-600 dark:text-slate-300 cursor-pointer'
                } ${
                  isCellFocused('startDate')
                    ? 'ring-2 ring-inset ring-indigo-500/80 rounded-sm'
                    : ''
                }`}
                title={isSummary ? '子タスクから自動集計' : row.startDate}
              >
                {!isSummary && isCellEditing('startDate') ? (
                  <InlineDateInput
                    initialValue={row.startDate}
                    onCommit={(val) => {
                      if (val && val !== task.startDate) {
                        updateTask(task.id, { startDate: val });
                      }
                      setEditingCell(null);
                    }}
                    onCancel={() => setEditingCell(null)}
                  />
                ) : (
                  formatShortDate(row.startDate)
                )}
              </div>
              )}

              {/* End Date Cell */}
              {!compactMobileSplit && (
              <div
                onClick={(e) => {
                  handleRowClick(e, task.id, 'endDate');
                  if (!isSummary && !isMilestone) {
                    setEditingCell({ taskId: task.id, column: 'endDate' });
                  }
                }}
                className={`w-[74px] shrink-0 h-full px-1 hidden md:flex items-center justify-center font-mono text-[11px] ${
                  isSummary || isMilestone
                    ? 'text-slate-400 dark:text-slate-500 italic'
                    : 'text-slate-600 dark:text-slate-300 cursor-pointer'
                } ${
                  isCellFocused('endDate')
                    ? 'ring-2 ring-inset ring-indigo-500/80 rounded-sm'
                    : ''
                }`}
                title={
                  isSummary
                    ? '子タスクから自動集計'
                    : isMilestone
                      ? 'マイルストーン（開始日と同一）'
                      : row.endDate
                }
              >
                {!isSummary && !isMilestone && isCellEditing('endDate') ? (
                  <InlineDateInput
                    initialValue={row.endDate}
                    onCommit={(val) => {
                      if (val && val !== task.endDate) {
                        updateTask(task.id, { endDate: val });
                      }
                      setEditingCell(null);
                    }}
                    onCancel={() => setEditingCell(null)}
                  />
                ) : (
                  formatShortDate(row.endDate)
                )}
              </div>
              )}

              {/* Working Days Cell */}
              {!compactMobileSplit && (
              <div
                onClick={(e) => handleRowClick(e, task.id, 'duration')}
                className="w-12 shrink-0 px-1.5 text-right font-mono text-[11px] text-slate-500 dark:text-slate-400 hidden lg:block"
                title={`営業日: ${row.workingDays}日 / 暦日: ${row.durationDays}日`}
              >
                {isMilestone ? '0日' : `${row.workingDays}日`}
              </div>
              )}

              {/* Progress Cell */}
              {!compactMobileSplit && (
              <div
                onClick={(e) => {
                  handleRowClick(e, task.id, 'progress');
                  if (!isSummary) setEditingCell({ taskId: task.id, column: 'progress' });
                }}
                className={`w-16 shrink-0 h-full px-2 flex flex-col justify-center ${
                  isSummary ? 'opacity-80' : 'cursor-pointer'
                } ${
                  isCellFocused('progress')
                    ? 'ring-2 ring-inset ring-indigo-500/80 rounded-sm'
                    : ''
                }`}
                title={isSummary ? '子タスクの期間加重平均' : 'クリックして進捗率(%)を編集'}
              >
                {!isSummary && isCellEditing('progress') ? (
                  <InlineNumberInput
                    initialValue={row.progress}
                    onCommit={(val) => {
                      updateTask(task.id, { progress: val });
                      setEditingCell(null);
                    }}
                    onCancel={() => setEditingCell(null)}
                  />
                ) : (
                  <>
                    <div className="text-[11px] font-mono text-right text-slate-600 dark:text-slate-300 leading-none mb-1">
                      {row.progress}%
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${row.progress}%`,
                          backgroundColor:
                            row.progress >= 100
                              ? '#10b981'
                              : task.color || currentProject?.settings.defaultTaskColor || '#4f46e5',
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
              )}
            </div>
          );
        })}

        <div style={{ height: bottomSpacer }} />

        {/* Spreadsheet-like Quick Add Row */}
        <form
          onSubmit={handleQuickCreate}
          style={{ height: rowHeight }}
          className="flex items-center px-2 sm:px-3 gap-1.5 sm:gap-2 border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/40 dark:bg-slate-900/30"
        >
          <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            type="text"
            enterKeyHint="done"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={compactMobileSplit ? 'タスクを追加...' : '新しいタスク名を入力して Enter...'}
            className="flex-1 min-w-0 bg-transparent text-base sm:text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none"
          />
          {quickTitle.trim() && (
            <button
              type="submit"
              className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-600 text-white active:bg-indigo-700"
            >
              追加
            </button>
          )}
        </form>
        {/* Bottom padding matching timeline */}
        <div className="h-24" />
      </div>
    </div>
  );
};

/* --- Inline Editor Helpers --- */

const InlineTextInput: React.FC<{
  initialValue: string;
  onCommit: (val: string) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <input
      ref={inputRef}
      type="text"
      enterKeyHint="done"
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => onCommit(val)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          onCommit(val);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
      className="w-full min-w-0 px-1 py-0.5 text-base sm:text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-indigo-500 rounded focus:outline-none"
    />
  );
};

const InlineDateInput: React.FC<{
  initialValue: string;
  onCommit: (val: string) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <input
      ref={inputRef}
      type="date"
      value={val}
      onChange={(e) => {
        setVal(e.target.value);
      }}
      onBlur={() => onCommit(val)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          onCommit(val);
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
      className="w-full text-[10px] bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-indigo-500 rounded px-0.5 py-0.5 focus:outline-none"
    />
  );
};

const InlineNumberInput: React.FC<{
  initialValue: number;
  onCommit: (val: number) => void;
  onCancel: () => void;
}> = ({ initialValue, onCommit, onCancel }) => {
  const [val, setVal] = useState(String(initialValue));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const num = Number(val);
    onCommit(Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : initialValue);
  };

  return (
    <input
      ref={inputRef}
      type="number"
      inputMode="numeric"
      enterKeyHint="done"
      min={0}
      max={100}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={submit}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
      className="w-full text-right text-base sm:text-xs font-mono bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-indigo-500 rounded px-1 py-0.5 focus:outline-none"
    />
  );
};

const AssigneePopover: React.FC<{
  members: Member[];
  selectedIds: string[];
  newMemberName: string;
  setNewMemberName: (v: string) => void;
  onToggle: (memberId: string) => void;
  onCreateMember: () => void;
  onClose: () => void;
}> = ({
  members,
  selectedIds,
  newMemberName,
  setNewMemberName,
  onToggle,
  onCreateMember,
  onClose,
}) => {
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [onClose]);

  return (
    <div
      ref={popRef}
      onClick={(e) => e.stopPropagation()}
      className="absolute right-0 top-full mt-1 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 z-50"
    >
      <div className="text-[11px] font-semibold text-slate-400 px-1.5 mb-1">担当者を選択</div>
      <div className="max-h-40 overflow-y-auto space-y-0.5">
        {members.map((m) => {
          const checked = selectedIds.includes(m.id);
          return (
            <label
              key={m.id}
              className="flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-xs"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(m.id)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: m.color }}
              />
              <span className="truncate text-slate-700 dark:text-slate-200">{m.name}</span>
            </label>
          );
        })}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onCreateMember();
        }}
        className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1"
      >
        <input
          type="text"
          enterKeyHint="done"
          value={newMemberName}
          onChange={(e) => setNewMemberName(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
          }}
          placeholder="新規メンバー..."
          className="flex-1 min-w-0 text-base sm:text-xs px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          className="shrink-0 p-1.5 sm:p-1 rounded bg-indigo-600 text-white hover:bg-indigo-700"
          title="メンバーを追加して割り当て"
        >
          <UserPlus className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
