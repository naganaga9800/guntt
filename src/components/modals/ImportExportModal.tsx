import React, { useRef, useState } from 'react';
import {
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import type { ComputedTaskRow } from '../../domain/types';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import {
  parseProjectFromJson,
  serializeProjectToJson,
  triggerFileDownload,
} from '../../persistence/jsonIO';
import { parseProjectFromCsv, serializeProjectToCsv } from '../../persistence/csvIO';
import {
  exportGanttAsPdfPrint,
  exportGanttAsPng,
  exportGanttAsSvg,
} from '../../persistence/exportRenderer';

interface ImportExportModalProps {
  rows: ComputedTaskRow[];
  criticalDependencyIds: Set<string>;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  rows,
  criticalDependencyIds,
}) => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);
  const zoomLevel = useUiStore((s) => s.zoomLevel);
  const showCriticalPath = useUiStore((s) => s.showCriticalPath);
  const showDependencies = useUiStore((s) => s.showDependencies);
  const pushToast = useUiStore((s) => s.pushToast);

  const currentProject = useProjectStore((s) => s.currentProject);
  const tasks = useProjectStore((s) => s.tasks);
  const dependencies = useProjectStore((s) => s.dependencies);
  const importSnapshot = useProjectStore((s) => s.importSnapshot);

  const [tab, setTab] = useState<'export' | 'import'>('export');
  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (activeModal !== 'io' || !currentProject) return null;

  const snapshot = { project: currentProject, tasks, dependencies };
  const safeName = currentProject.name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'guntt-project';

  const renderOpts = {
    project: currentProject,
    rows,
    dependencies,
    criticalDependencyIds,
    zoom: zoomLevel,
    showCriticalPath,
    showDependencies,
  };

  const handleExportJson = () => {
    const json = serializeProjectToJson(snapshot);
    triggerFileDownload(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `${safeName}.json`
    );
    pushToast('JSON バックアップを出力しました', 'success');
  };

  const handleExportCsv = () => {
    const csv = serializeProjectToCsv(snapshot);
    triggerFileDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `${safeName}.csv`
    );
    pushToast('CSV (Excel互換) を出力しました', 'success');
  };

  const handleExportPng = async () => {
    setBusy(true);
    try {
      await exportGanttAsPng(renderOpts);
      pushToast('高解像度 PNG 画像を出力しました', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'PNG出力に失敗しました', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSvg = () => {
    exportGanttAsSvg(renderOpts);
    pushToast('ベクター SVG 画像を出力しました', 'success');
  };

  const handleExportPdf = () => {
    try {
      exportGanttAsPdfPrint(renderOpts);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'PDF印刷を開けませんでした', 'error');
    }
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    setBusy(true);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const imported = lower.endsWith('.json')
        ? parseProjectFromJson(text)
        : parseProjectFromCsv(text, file.name.replace(/\.[^.]+$/, ''));

      await importSnapshot(imported);
      pushToast(
        `「${imported.project.name}」(${imported.tasks.length}タスク) をインポートしました`,
        'success'
      );
      setActiveModal('none');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'ファイルの読み込みに失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={() => setActiveModal('none')}
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            インポート / エクスポート
          </h2>
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 px-5 pt-2 gap-4 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('export')}
            className={`pb-2.5 border-b-2 transition ${
              tab === 'export'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            エクスポート（書き出し）
          </button>
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`pb-2.5 border-b-2 transition ${
              tab === 'import'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            インポート（読み込み）
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'export' ? (
            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  画像・PDF 出力（スクロール外も含め全域を見切れなしで描画）
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExportPng()}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 transition cursor-pointer"
                  >
                    <FileImage className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      PNG 画像
                    </span>
                    <span className="text-[10px] text-slate-400">高解像度</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportPdf}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 transition cursor-pointer"
                  >
                    <Printer className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      PDF / 印刷
                    </span>
                    <span className="text-[10px] text-slate-400">A3横向き最適</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportSvg}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 transition cursor-pointer"
                  >
                    <FileCode2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      SVG 出力
                    </span>
                    <span className="text-[10px] text-slate-400">拡大劣化なし</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  データ出力（共有・バックアップ・Excel連携）
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 transition text-left cursor-pointer"
                  >
                    <FileJson className="w-5 h-5 text-amber-500 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        JSON 完全バックアップ
                      </div>
                      <div className="text-[10px] text-slate-400">全設定・依存関係を完全保持</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 transition text-left cursor-pointer"
                  >
                    <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        CSV (Excel互換)
                      </div>
                      <div className="text-[10px] text-slate-400">BOM付 UTF-8・WBS階層付</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files[0];
                  if (f) void handleImportFile(f);
                }}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 rounded-xl p-8 text-center cursor-pointer transition bg-slate-50/50 dark:bg-slate-950/50"
              >
                <Upload className="w-8 h-8 text-indigo-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  JSON または CSV ファイルをドロップ / クリックして選択
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  新しいプロジェクトとして安全にインポートされます（既存データは上書きされません）
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportFile(f);
                    e.target.value = '';
                  }}
                />
              </div>

              {importError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-xs text-red-600 dark:text-red-400">
                  {importError}
                </div>
              )}

              <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3 leading-relaxed">
                <strong>CSV フォーマットのヒント:</strong>
                <br />
                列「WBS, タスク名, 種別, 開始日, 終了日, 進捗率(%), 担当者, 先行タスク,
                メモ」に対応しています。WBS 番号（例: <code>1.1</code>）から親階層を、先行タスク（例:{' '}
                <code>1.1FS+1</code>）から依存関係を自動で復元します。
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
