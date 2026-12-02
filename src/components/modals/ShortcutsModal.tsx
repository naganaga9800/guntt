import React from 'react';
import { Keyboard, MousePointerClick, X } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';

const KEY_ITEMS = [
  { keys: ['↑', '↓', '←', '→'], desc: 'フォーカスセルを移動' },
  { keys: ['Enter', 'F2'], desc: 'セルのインライン編集を開始' },
  { keys: ['Tab', 'Shift+Tab'], desc: '右 / 左のセルへ移動' },
  { keys: ['Ctrl', 'Enter'], desc: '選択行の直下に新しいタスクを追加' },
  { keys: ['Alt', '→ / ←'], desc: 'タスクをインデント（子化） / アウトデント' },
  { keys: ['Space'], desc: '親タスクの折りたたみ / 展開を切替' },
  { keys: ['Ctrl', 'Z / Y'], desc: '元に戻す (Undo) / やり直す (Redo)' },
  { keys: ['Ctrl', 'D'], desc: '選択タスクを複製' },
  { keys: ['Delete'], desc: '選択タスクを削除（トーストから即復元可）' },
  { keys: ['T'], desc: 'タイムラインを「今日」の位置へスクロール' },
  { keys: ['Esc'], desc: '編集キャンセル / ドロワー・モーダルを閉じる' },
];

const MOUSE_ITEMS = [
  { action: 'バー中央をドラッグ', desc: '日程を移動（複数選択時は一括移動）' },
  { action: 'バーの左右端をドラッグ', desc: '開始日 / 終了日をリサイズ' },
  { action: 'バー下部の◆ハンドルをドラッグ', desc: '進捗率を 0〜100% 調整（Shiftで1%刻み）' },
  { action: 'バー左右の●から他タスクへドラッグ', desc: '依存関係矢印 (FS/SS/FF/SF) を視覚接続' },
  { action: '依存関係矢印をクリック', desc: '接続タイプ・ラグ日数の編集 / 削除' },
  { action: '左端のグリップをドラッグ', desc: '行の並び替え＆階層ネスト（上・中・下）' },
  { action: 'バーをダブルクリック', desc: '右サイド詳細パネル（メモ・依存管理）を開く' },
  { action: 'Ctrl + マウスホイール', desc: '日 / 週 / 月 / 四半期のズームを切替' },
];

export const ShortcutsModal: React.FC = () => {
  const activeModal = useUiStore((s) => s.activeModal);
  const setActiveModal = useUiStore((s) => s.setActiveModal);

  if (activeModal !== 'shortcuts') return null;

  return (
    <div
      onClick={() => setActiveModal('none')}
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            操作ガイド & ショートカット一覧
          </h2>
          <button
            type="button"
            onClick={() => setActiveModal('none')}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">
              <Keyboard className="w-4 h-4 text-indigo-500" />
              キーボード操作
            </div>
            <div className="space-y-2">
              {KEY_ITEMS.map((item) => (
                <div
                  key={item.desc}
                  className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800/80"
                >
                  <span className="text-slate-600 dark:text-slate-300">{item.desc}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.keys.map((k) => (
                      <kbd
                        key={k}
                        className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">
              <MousePointerClick className="w-4 h-4 text-emerald-500" />
              タイムライン & テーブル操作
            </div>
            <div className="space-y-2.5">
              {MOUSE_ITEMS.map((item) => (
                <div
                  key={item.action}
                  className="pb-2 border-b border-slate-100 dark:border-slate-800/80"
                >
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {item.action}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
