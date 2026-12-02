import React, { useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { createSampleProject } from '../../domain/sampleData';

export const NewProjectModal: React.FC = () => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const pushToast = useUiStore((s) => s.pushToast);

  const createProject = useProjectStore((s) => s.createProject);
  const importSnapshot = useProjectStore((s) => s.importSnapshot);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState<'starter' | 'empty' | 'sample'>('starter');

  if (activeModal !== 'newProject') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim() || '新規プロジェクト';

    if (template === 'sample') {
      const sample = createSampleProject();
      const newId = `proj-${crypto.randomUUID().slice(0, 8)}`;
      sample.project.id = newId;
      sample.project.name = trimmed;
      if (description.trim()) sample.project.description = description.trim();
      sample.tasks = sample.tasks.map((t) => ({ ...t, projectId: newId }));
      sample.dependencies = sample.dependencies.map((d) => ({ ...d, projectId: newId }));
      await importSnapshot(sample);
    } else {
      await createProject(trimmed, description, template === 'starter');
    }

    pushToast(`プロジェクト「${trimmed}」を作成しました`, 'success');
    setName('');
    setDescription('');
    setActiveModal('none');
  };

  return (
    <div
      onClick={() => setActiveModal('none')}
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              新規プロジェクト作成
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              プロジェクト名
            </label>
            <input
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: 2027年Q1 新製品ローンチ計画"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              概要（任意）
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="目的やスコープのメモ..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              初期構成
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'starter', label: 'シンプル', desc: '基本タスク2件' },
                { id: 'sample', label: 'フルサンプル', desc: 'WBS・依存関係付' },
                { id: 'empty', label: '空から開始', desc: 'タスク 0件' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTemplate(opt.id as 'starter' | 'empty' | 'sample')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    template === opt.id
                      ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-500 text-indigo-700 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-semibold">{opt.label}</div>
                  <div className="text-[10px] opacity-75 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium"
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              作成する
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
