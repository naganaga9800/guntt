import React, { useState } from 'react';
import { GitBranch, Plus, Trash2, X } from 'lucide-react';
import { TASK_COLORS } from '../../domain/types';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';

const WEEKDAY_LABELS = [
  { day: 1, label: '月' },
  { day: 2, label: '火' },
  { day: 3, label: '水' },
  { day: 4, label: '木' },
  { day: 5, label: '金' },
  { day: 6, label: '土' },
  { day: 0, label: '日' },
];

export const ProjectSettingsModal: React.FC = () => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const pushToast = useUiStore((s) => s.pushToast);

  const currentProject = useProjectStore((s) => s.currentProject);
  const updateProjectMeta = useProjectStore((s) => s.updateProjectMeta);
  const updateProjectSettings = useProjectStore((s) => s.updateProjectSettings);
  const addMember = useProjectStore((s) => s.addMember);
  const updateMember = useProjectStore((s) => s.updateMember);
  const removeMember = useProjectStore((s) => s.removeMember);
  const saveBaseline = useProjectStore((s) => s.saveBaseline);
  const clearBaseline = useProjectStore((s) => s.clearBaseline);

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberColor, setNewMemberColor] = useState<string>(TASK_COLORS[0]);

  if (activeModal !== 'settings' || !currentProject) return null;

  const { settings } = currentProject;

  const toggleWorkday = (day: number) => {
    const exists = settings.workdays.includes(day);
    const next = exists
      ? settings.workdays.filter((d) => d !== day)
      : [...settings.workdays, day].sort();
    if (next.length === 0) return;
    updateProjectSettings({ workdays: next });
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    addMember(newMemberName.trim(), newMemberColor);
    setNewMemberName('');
    setNewMemberColor(TASK_COLORS[(currentProject.members.length + 1) % TASK_COLORS.length]);
  };

  return (
    <div
      onClick={() => setActiveModal('none')}
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90dvh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">プロジェクト設定</h2>
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 text-xs">
          {/* Basic Info */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">基本情報</h3>
            <div>
              <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                プロジェクト名
              </label>
              <input
                type="text"
                value={currentProject.name}
                onChange={(e) => updateProjectMeta({ name: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                説明
              </label>
              <textarea
                rows={2}
                value={currentProject.description}
                onChange={(e) => updateProjectMeta({ description: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
          </section>

          {/* Calendar & Schedule */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              稼働日・スケジュール設定
            </h3>
            <div>
              <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1.5">
                稼働曜日
              </label>
              <div className="flex items-center gap-1.5">
                {WEEKDAY_LABELS.map(({ day, label }) => {
                  const active = settings.workdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleWorkday(day)}
                      className={`w-9 h-8 rounded-lg font-semibold border transition ${
                        active
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.skipHolidays}
                  onChange={(e) => updateProjectSettings({ skipHolidays: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                日本の国民の祝日を非稼働日として表示・営業日計算から除外する
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.autoSchedule}
                  onChange={(e) => updateProjectSettings({ autoSchedule: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                依存関係に基づく自動スケジュール連動を有効にする
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.showWeekends}
                  onChange={(e) => updateProjectSettings({ showWeekends: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                タイムラインに土日の背景網掛けを表示する
              </label>
            </div>
          </section>

          {/* Baseline */}
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              予定基準線（ベースライン）
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  saveBaseline();
                  pushToast('現在のスケジュールを基準線として保存しました', 'success', true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-medium hover:bg-indigo-100 dark:hover:bg-indigo-500/25"
              >
                <GitBranch className="w-3.5 h-3.5" />
                現在の日程を基準線に記録
              </button>
              <button
                type="button"
                onClick={() => {
                  clearBaseline();
                  pushToast('基準線をクリアしました', 'info', true);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                基準線をクリア
              </button>
            </div>
          </section>

          {/* Members */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              メンバー管理 ({currentProject.members.length})
            </h3>
            <div className="space-y-1.5">
              {currentProject.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-2 p-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800"
                >
                  <input
                    type="color"
                    value={m.color}
                    onChange={(e) => updateMember(m.id, { color: e.target.value })}
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                  />
                  <input
                    type="text"
                    value={m.name}
                    onChange={(e) => updateMember(m.id, { name: e.target.value })}
                    className="flex-1 px-2 py-1 rounded bg-transparent text-slate-800 dark:text-slate-100 focus:bg-slate-50 dark:focus:bg-slate-800 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeMember(m.id)}
                    className="p-1 text-slate-400 hover:text-red-500"
                    title="メンバーを削除"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddMember} className="flex items-center gap-2">
              <input
                type="color"
                value={newMemberColor}
                onChange={(e) => setNewMemberColor(e.target.value)}
                className="w-7 h-7 shrink-0 rounded cursor-pointer border-0 bg-transparent"
              />
              <input
                type="text"
                enterKeyHint="done"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                placeholder="新しいメンバー名..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-base sm:text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
              <button
                type="submit"
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700"
              >
                <Plus className="w-3.5 h-3.5" />
                追加
              </button>
            </form>
          </section>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end bg-slate-50/70 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
