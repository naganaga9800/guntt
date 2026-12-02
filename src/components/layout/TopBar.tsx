import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  FolderPlus,
  GitBranch,
  HelpCircle,
  Moon,
  Plus,
  Redo2,
  Settings,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

export const TopBar: React.FC = () => {
  const projects = useProjectStore((s) => s.projects);
  const currentProject = useProjectStore((s) => s.currentProject);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const historyPastCount = useProjectStore((s) => s.historyPast.length);
  const historyFutureCount = useProjectStore((s) => s.historyFuture.length);
  const switchProject = useProjectStore((s) => s.switchProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const saveBaseline = useProjectStore((s) => s.saveBaseline);

  const darkMode = useUiStore((s) => s.darkMode);
  const toggleDarkMode = useUiStore((s) => s.toggleDarkMode);
  const showBaseline = useUiStore((s) => s.showBaseline);
  const toggleBaseline = useUiStore((s) => s.toggleBaseline);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const pushToast = useUiStore((s) => s.pushToast);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const handleDeleteProject = async (e: React.MouseEvent, projectId: string, name: string) => {
    e.stopPropagation();
    if (!window.confirm(`プロジェクト「${name}」を削除しますか？（元に戻せません）`)) return;
    await deleteProject(projectId);
    setMenuOpen(false);
    pushToast(`「${name}」を削除しました`, 'info');
  };

  return (
    <header className="h-12 shrink-0 flex items-center justify-between px-3 border-b border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950 select-none z-30">
      {/* Left: Brand & Project Switcher */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center shadow-sm shadow-indigo-500/30">
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
              <rect x="3" y="5" width="10" height="3.2" rx="1.6" fill="white" />
              <rect x="7" y="10.4" width="14" height="3.2" rx="1.6" fill="#c7d2fe" />
              <rect x="11" y="15.8" width="9" height="3.2" rx="1.6" fill="#6ee7b7" />
            </svg>
          </div>
          <span className="font-bold text-sm tracking-tight text-slate-900 dark:text-white hidden sm:inline">
            Guntt
          </span>
        </div>

        <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>

        {/* Project Dropdown */}
        <div className="relative min-w-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition max-w-[140px] sm:max-w-[280px]"
          >
            <span className="truncate">{currentProject?.name ?? '読み込み中...'}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {menuOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-50">
              <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                プロジェクト切替 ({projects.length})
              </div>
              <div className="max-h-64 overflow-y-auto py-1">
                {projects.map((p) => {
                  const isCurrent = p.id === currentProject?.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        void switchProject(p.id);
                        setMenuOpen(false);
                      }}
                      className={`group flex items-center justify-between px-3 py-2 text-sm cursor-pointer transition ${
                        isCurrent
                          ? 'bg-indigo-50/80 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isCurrent ? 'opacity-100 text-indigo-600 dark:text-indigo-400' : 'opacity-0'
                          }`}
                        />
                        <span className="truncate">{p.name}</span>
                      </div>
                      {projects.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteProject(e, p.id, p.name)}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/50 text-slate-400 hover:text-red-600 transition"
                          title="プロジェクトを削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1 px-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setActiveModal('newProject');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition"
                >
                  <FolderPlus className="w-4 h-4" />
                  新規プロジェクトを作成
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Save indicator */}
        <span
          className={`hidden md:inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full font-medium ${
            saveStatus === 'saved'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'
              : saveStatus === 'saving'
                ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400'
                : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              saveStatus === 'saved'
                ? 'bg-emerald-500'
                : saveStatus === 'saving'
                  ? 'bg-amber-500 animate-pulse'
                  : 'bg-red-500'
            }`}
          />
          {saveStatus === 'saved' ? '保存済' : saveStatus === 'saving' ? '保存中' : '保存エラー'}
        </span>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-1">
        {/* Undo / Redo */}
        <div className="flex items-center mr-1 border-r border-slate-200 dark:border-slate-800 pr-2 gap-0.5">
          <button
            type="button"
            disabled={historyPastCount === 0}
            onClick={() => {
              if (undo()) pushToast('操作を元に戻しました', 'info');
            }}
            title={`元に戻す (Ctrl+Z) [${historyPastCount}]`}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={historyFutureCount === 0}
            onClick={() => {
              if (redo()) pushToast('操作をやり直しました', 'info');
            }}
            title={`やり直す (Ctrl+Y) [${historyFutureCount}]`}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        {/* Baseline quick toggle */}
        <button
          type="button"
          onClick={() => {
            if (!showBaseline) {
              const hasAny = useProjectStore
                .getState()
                .tasks.some((t) => Boolean(t.baselineStartDate));
              if (!hasAny) {
                saveBaseline();
                pushToast('現在のスケジュールを基準線（ベースライン）として記録しました', 'success', true);
              }
            }
            toggleBaseline();
          }}
          title="基準線（ベースライン）比較の表示切替"
          className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            showBaseline
              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          基準線
        </button>

        {/* Import / Export */}
        <button
          type="button"
          onClick={() => setActiveModal('io')}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title="JSON / CSV 入出力・PNG / PDF 出力"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">入出力</span>
        </button>

        {/* Project Settings */}
        <button
          type="button"
          onClick={() => setActiveModal('settings')}
          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title="プロジェクト・メンバー・稼働日設定"
        >
          <Settings className="w-4 h-4" />
        </button>

        {/* New project quick icon */}
        <button
          type="button"
          onClick={() => setActiveModal('newProject')}
          className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title="新規プロジェクト作成"
        >
          <Plus className="w-4 h-4" />
        </button>

        {/* Shortcuts Help */}
        <button
          type="button"
          onClick={() => setActiveModal('shortcuts')}
          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title="キーボードショートカット・操作ガイド (?)"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={toggleDarkMode}
          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title={darkMode ? 'ライトモードへ切替' : 'ダークモードへ切替'}
        >
          {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};
